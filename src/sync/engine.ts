import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { syncClocks, syncOutbox, syncPending, syncState, syncTombstones } from '@/db/schema';
import { inTransaction, type Tx } from '@/db/transaction';
import type { AppDatabase } from '@/db/types';
import { createId } from '@/lib/id';

import { decodeHlc, encodeHlc, receive, tick, type Hlc } from './hlc';
import {
  isSyncedTable,
  SHARED_SETTINGS,
  SYNCED_TABLES,
  UPDATED_AT,
  type SyncedTable,
} from './tables';

/**
 * Merge engine of the device sync. Local and testable: it knows nothing about
 * the network, the server or encryption.
 *
 * - Local writes are recorded by triggers in sync_outbox (only while
 *   recording is on). collectLocalChanges() turns them into changes with a
 *   logical timestamp (HLC) and keeps them in sync_pending until sent.
 * - applyRemoteChanges() merges other devices' changes: per field, the most
 *   recent timestamp wins; a deleted row never comes back.
 */

/** One change of one row, as exchanged between devices. */
export type Change = {
  hlc: string;
  table: SyncedTable;
  rowId: string;
  op: 'upsert' | 'delete';
  /** Columns changed (an insert lists them all). */
  fields: string[];
  /** The whole row (SQLite column names) for an upsert; null for a delete. */
  data: Record<string, unknown> | null;
};

// --- Device state -------------------------------------------------------------

async function getState(db: AppDatabase, key: string): Promise<string | undefined> {
  const row = await db.select().from(syncState).where(eq(syncState.key, key)).get();
  return row?.value;
}

async function setState(db: AppDatabase, key: string, value: string | null) {
  if (value === null) {
    await db.delete(syncState).where(eq(syncState.key, key)).run();
    return;
  }
  await db
    .insert(syncState)
    .values({ key, value })
    .onConflictDoUpdate({ target: syncState.key, set: { value } })
    .run();
}

/** This device's id in the timestamps (random, created once). */
export async function deviceId(db: AppDatabase): Promise<string> {
  const existing = await getState(db, 'deviceId');
  if (existing) return existing;
  const id = createId().replace(/-/g, '').slice(0, 12);
  await setState(db, 'deviceId', id);
  return id;
}

async function loadClock(db: AppDatabase): Promise<Hlc> {
  const saved = await getState(db, 'clock');
  return saved ? decodeHlc(saved) : { ms: 0, counter: 0, node: await deviceId(db) };
}

const saveClock = (db: AppDatabase, clock: Hlc) => setState(db, 'clock', encodeHlc(clock));

/** Starts recording local writes (sync turned on). */
export async function startRecording(db: AppDatabase) {
  await deviceId(db);
  await setState(db, 'recording', '1');
}

/** Stops recording and forgets what wasn't sent (sync turned off). */
export async function stopRecording(db: AppDatabase) {
  await inTransaction(db, async (tx) => {
    await setState(tx, 'recording', null);
    await tx.delete(syncOutbox).run();
    await tx.delete(syncPending).run();
  });
}

export const isRecording = async (db: AppDatabase) => (await getState(db, 'recording')) === '1';

// --- Local changes ------------------------------------------------------------

type OutboxRow = typeof syncOutbox.$inferSelect;

/**
 * Turns the recorded writes into changes: several writes to the same row
 * become one (fields merged, last data, a delete wins), each gets a logical
 * timestamp from the moment it happened, and the field clocks move forward.
 * Returns how many changes were added to the pending ones.
 */
export async function collectLocalChanges(db: AppDatabase): Promise<number> {
  return inTransaction(db, async (tx) => {
    const rows = await tx.select().from(syncOutbox).orderBy(asc(syncOutbox.seq)).all();
    if (rows.length === 0) return 0;

    const groups = new Map<string, OutboxRow[]>();
    for (const row of rows) {
      const key = `${row.tableName}\u0000${row.rowId}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }

    const changes: (Omit<Change, 'hlc'> & { changedAt: number })[] = [];
    for (const writes of groups.values()) {
      const last = writes[writes.length - 1];
      if (!isSyncedTable(last.tableName)) continue;
      const table = last.tableName;
      const changedAt = Math.max(...writes.map((w) => w.changedAt));
      if (last.op === 'delete') {
        changes.push({ table, rowId: last.rowId, op: 'delete', fields: [], data: null, changedAt });
        continue;
      }
      // Writes after the last delete (a re-insert) are what counts
      const since = writes.slice(writes.map((w) => w.op).lastIndexOf('delete') + 1);
      const all = SYNCED_TABLES[table].columns.filter((c) => c !== UPDATED_AT);
      const fields = new Set<string>();
      for (const w of since) {
        const listed = w.fields === null ? all : (JSON.parse(w.fields) as (string | null)[]);
        for (const f of listed) if (f) fields.add(f);
      }
      // Only updated_at moved (the trigger that keeps it): nothing to sync
      if (fields.size === 0) continue;
      const data = JSON.parse(since[since.length - 1].data ?? 'null');
      changes.push({
        table,
        rowId: last.rowId,
        op: 'upsert',
        fields: [...fields],
        data,
        changedAt,
      });
    }

    let clock = await loadClock(tx);
    changes.sort((a, b) => a.changedAt - b.changedAt);
    for (const { changedAt, ...change } of changes) {
      clock = tick(clock, changedAt);
      const hlc = encodeHlc(clock);
      await tx
        .insert(syncPending)
        .values({
          hlc,
          tableName: change.table,
          rowId: change.rowId,
          op: change.op,
          fields: JSON.stringify(change.fields),
          data: change.data ? JSON.stringify(change.data) : null,
        })
        .run();
      await setFieldClocks(tx, change.table, change.rowId, change.fields, hlc);
    }
    await saveClock(tx, clock);
    const maxSeq = rows[rows.length - 1].seq;
    await tx.run(sql`DELETE FROM sync_outbox WHERE seq <= ${maxSeq}`);
    return changes.length;
  });
}

/** Changes made here and not yet sent, oldest first. */
export async function pendingChanges(db: AppDatabase, limit = 500): Promise<Change[]> {
  const rows = await db.select().from(syncPending).orderBy(asc(syncPending.hlc)).limit(limit).all();
  return rows.map((r) => ({
    hlc: r.hlc,
    table: r.tableName as SyncedTable,
    rowId: r.rowId,
    op: r.op,
    fields: JSON.parse(r.fields),
    data: r.data ? JSON.parse(r.data) : null,
  }));
}

/** The server has them: they are no longer pending. */
export async function markSent(db: AppDatabase, hlcs: string[]) {
  for (let i = 0; i < hlcs.length; i += 100) {
    await db
      .delete(syncPending)
      .where(inArray(syncPending.hlc, hlcs.slice(i, i + 100)))
      .run();
  }
}

// --- Remote changes -----------------------------------------------------------

async function setFieldClocks(tx: Tx, table: string, rowId: string, fields: string[], hlc: string) {
  for (const field of fields) {
    await tx
      .insert(syncClocks)
      .values({ tableName: table, rowId, field, hlc })
      .onConflictDoUpdate({
        target: [syncClocks.tableName, syncClocks.rowId, syncClocks.field],
        set: { hlc },
      })
      .run();
  }
}

const id = (name: string) => sql.identifier(name);

async function rowExists(tx: Tx, table: SyncedTable, rowId: string): Promise<boolean> {
  const pk = SYNCED_TABLES[table].pk;
  const row = await tx.get(sql`SELECT 1 AS found FROM ${id(table)} WHERE ${id(pk)} = ${rowId}`);
  return Boolean(row && (Array.isArray(row) ? row.length : Object.keys(row as object).length));
}

/** References each table has to others: column → table, and whether it may be NULL. */
const REFERENCES: Partial<Record<SyncedTable, [string, SyncedTable, boolean][]>> = {
  transactions: [
    ['account_id', 'accounts', false],
    ['to_account_id', 'accounts', true],
    ['category_id', 'categories', true],
    ['recurring_id', 'recurring', true],
  ],
  recurring: [
    ['account_id', 'accounts', false],
    ['to_account_id', 'accounts', true],
    ['category_id', 'categories', true],
  ],
  budgets: [['category_id', 'categories', true]],
};

/**
 * Deleting a row that this device still references (e.g. a category deleted
 * elsewhere while a transaction was added here): the references go too, the
 * same way on every device. Optional ones become NULL; transactions and rules
 * of a deleted account are deleted with it, budgets of a deleted category too.
 */
async function releaseReferences(tx: Tx, table: SyncedTable, rowId: string) {
  if (table === 'categories') {
    await tx.run(sql`DELETE FROM budgets WHERE category_id = ${rowId}`);
    await tx.run(sql`UPDATE transactions SET category_id = NULL WHERE category_id = ${rowId}`);
    await tx.run(sql`UPDATE recurring SET category_id = NULL WHERE category_id = ${rowId}`);
  } else if (table === 'accounts') {
    await tx.run(
      sql`DELETE FROM transactions WHERE account_id = ${rowId} OR to_account_id = ${rowId}`,
    );
    await tx.run(
      sql`DELETE FROM recurring WHERE account_id = ${rowId} OR to_account_id = ${rowId}`,
    );
  } else if (table === 'recurring') {
    await tx.run(sql`UPDATE transactions SET recurring_id = NULL WHERE recurring_id = ${rowId}`);
  }
}

/**
 * Merges changes from other devices (any order: they are sorted by time).
 * Local writes are collected first, so their timestamps take part in the
 * comparison. Returns how many changes changed something here.
 */
export async function applyRemoteChanges(
  db: AppDatabase,
  incoming: Change[],
  nowMs = Date.now(),
): Promise<number> {
  await collectLocalChanges(db);
  const me = await deviceId(db);
  const changes = [...incoming]
    .filter((c) => isSyncedTable(c.table) && decodeHlc(c.hlc).node !== me)
    .sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0));
  if (changes.length === 0) return 0;

  // Rows created in this batch: references to them are fine even if they come later
  const created = new Set(
    changes.filter((c) => c.op === 'upsert').map((c) => `${c.table}\u0000${c.rowId}`),
  );

  return inTransaction(db, async (tx) => {
    await setState(tx, 'applying', '1');
    await tx.run(sql`PRAGMA defer_foreign_keys = ON`);
    let clock = await loadClock(tx);
    let applied = 0;
    for (const change of changes) {
      clock = receive(clock, decodeHlc(change.hlc), nowMs);
      if (await applyOne(tx, change, created)) applied++;
    }
    await saveClock(tx, clock);
    await setState(tx, 'applying', null);
    return applied;
  });
}

async function applyOne(tx: Tx, change: Change, created: Set<string>): Promise<boolean> {
  const { table, rowId } = change;
  const { pk, columns } = SYNCED_TABLES[table];
  if (table === 'settings' && !(SHARED_SETTINGS as readonly string[]).includes(rowId)) {
    return false;
  }

  if (change.op === 'delete') {
    if (!(await rowExists(tx, table, rowId))) return false;
    await releaseReferences(tx, table, rowId);
    await tx.run(sql`DELETE FROM ${id(table)} WHERE ${id(pk)} = ${rowId}`);
    await tx
      .delete(syncClocks)
      .where(and(eq(syncClocks.tableName, table), eq(syncClocks.rowId, rowId)))
      .run();
    return true;
  }

  // Deleted here: it stays deleted
  const stone = await tx
    .select()
    .from(syncTombstones)
    .where(and(eq(syncTombstones.tableName, table), eq(syncTombstones.rowId, rowId)))
    .get();
  if (stone || !change.data) return false;
  const data = { ...change.data };

  if (!(await rowExists(tx, table, rowId))) {
    // New row: every column, with references to rows this device doesn't have removed
    for (const [column, target, optional] of REFERENCES[table] ?? []) {
      const ref = data[column];
      if (typeof ref !== 'string' || created.has(`${target}\u0000${ref}`)) continue;
      if (await rowExists(tx, target, ref)) continue;
      if (!optional) return false; // its account is gone: so is the transaction
      data[column] = null;
    }
    const cols = columns.filter((c) => c in data);
    await tx.run(
      sql`INSERT INTO ${id(table)} (${sql.join(
        cols.map((c) => id(c)),
        sql`, `,
      )}) VALUES (${sql.join(
        cols.map((c) => sql`${data[c] as never}`),
        sql`, `,
      )})`,
    );
    await setFieldClocks(
      tx,
      table,
      rowId,
      columns.filter((c) => c !== UPDATED_AT),
      change.hlc,
    );
    return true;
  }

  // Existing row: only the fields whose last change here is older
  const clocks = await tx
    .select()
    .from(syncClocks)
    .where(and(eq(syncClocks.tableName, table), eq(syncClocks.rowId, rowId)))
    .all();
  const known = new Map(clocks.map((c) => [c.field, c.hlc]));
  const winning = change.fields.filter(
    (f) =>
      (columns as readonly string[]).includes(f) &&
      f !== pk &&
      f in data &&
      (known.get(f) ?? '') < change.hlc,
  );
  if (winning.length === 0) return false;
  const assignments = winning.map((f) => sql`${id(f)} = ${data[f] as never}`);
  if (UPDATED_AT in data) assignments.push(sql`${id(UPDATED_AT)} = ${data[UPDATED_AT] as never}`);
  await tx.run(
    sql`UPDATE ${id(table)} SET ${sql.join(assignments, sql`, `)} WHERE ${id(pk)} = ${rowId}`,
  );
  await setFieldClocks(tx, table, rowId, winning, change.hlc);
  return true;
}
