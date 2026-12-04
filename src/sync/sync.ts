import { sql } from 'drizzle-orm';

import type { AppDatabase } from '@/db/types';

import { SyncHttpError, SyncServer, type RemoteChange } from './client';
import {
  decrypt,
  deriveKeys,
  encrypt,
  generateSyncCode,
  normalizeSyncCode,
  type SyncKeys,
} from './crypto';
import {
  applyRemoteChanges,
  buildSnapshot,
  collectLocalChanges,
  deviceId,
  getState,
  localRowKeys,
  markSent,
  pendingChanges,
  recordAllRows,
  recordDeletes,
  setState,
  tombstoneKeys,
  startRecording,
  stopRecording,
  wipeSyncedData,
  yieldRows,
  type Change,
} from './engine';
import { decodeHlc } from './hlc';
import { isSyncedTable } from './tables';

/**
 * Sync with the self-hosted server: what the Settings screen and the
 * background loop call. Changes travel encrypted with the key derived from
 * the sync code; the server address and the code stay in sync_state (never
 * in backups, never in the repository).
 */

/** Upload a snapshot once this many changes piled up after the last one. */
export const SNAPSHOT_EVERY = 1000;
const PUSH_BATCH = 500;

export type SyncOptions = {
  fetch?: typeof fetch;
  /** Shown in the device list of the other devices (encrypted). */
  deviceName?: string;
  now?: () => number;
  /** Changes after the last snapshot before uploading a new one. */
  snapshotEvery?: number;
  /** Upload a snapshot at the end of this round (e.g. after a restore). */
  forceSnapshot?: boolean;
};

/** How to join a vault that already has data. */
export type JoinMode = 'merge' | 'server' | 'local';

export type SyncConfig = { url: string; code: string; lastSeq: number };

// --- Configuration ------------------------------------------------------------

export async function getConfig(db: AppDatabase): Promise<SyncConfig | null> {
  const [url, code, lastSeq] = await Promise.all([
    getState(db, 'serverUrl'),
    getState(db, 'syncCode'),
    getState(db, 'lastSeq'),
  ]);
  if (!url || !code) return null;
  return { url, code, lastSeq: Number(lastSeq ?? 0) };
}

async function saveConfig(db: AppDatabase, config: SyncConfig) {
  await setState(db, 'serverUrl', config.url);
  await setState(db, 'syncCode', config.code);
  await setState(db, 'lastSeq', String(config.lastSeq));
}

export const isSyncEnabled = async (db: AppDatabase) => (await getConfig(db)) !== null;

/** The address as typed: https added if missing, no trailing slash. */
export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

type Connection = { server: SyncServer; keys: SyncKeys };

async function connect(
  db: AppDatabase,
  url: string,
  code: string,
  options: SyncOptions,
): Promise<Connection> {
  const keys = deriveKeys(code);
  const name = options.deviceName
    ? encrypt(keys.key, options.deviceName.slice(0, 60), 'device')
    : '';
  const server = new SyncServer(url, keys.token, await deviceId(db), name, options.fetch);
  return { server, keys };
}

/** Another device's name, as it sent it (empty if it can't be read). */
export function readDeviceName(code: string, blob: string): string {
  try {
    return blob ? decrypt(deriveKeys(code).key, blob, 'device') : '';
  } catch {
    return '';
  }
}

// --- Encryption of changes ----------------------------------------------------

type Packed = { t: string; r: string; o: Change['op']; f: string[]; d: Change['data'] };

function seal(keys: SyncKeys, change: Change) {
  const packed: Packed = {
    t: change.table,
    r: change.rowId,
    o: change.op,
    f: change.fields,
    d: change.data,
  };
  // The timestamp is the authenticated context: a blob can't be moved to another change
  return { hlc: change.hlc, blob: encrypt(keys.key, JSON.stringify(packed), change.hlc) };
}

function open(keys: SyncKeys, remote: Pick<RemoteChange, 'hlc' | 'blob'>): Change | null {
  const p = JSON.parse(decrypt(keys.key, remote.blob, remote.hlc)) as Packed;
  if (!isSyncedTable(p.t)) return null; // from a newer version of the app
  return { hlc: remote.hlc, table: p.t, rowId: p.r, op: p.o, fields: p.f, data: p.d };
}

const snapshotContext = (seq: number) => `snapshot:${seq}`;

async function readSnapshot(conn: Connection): Promise<{ seq: number; changes: Change[] }> {
  const { seq, blob } = await conn.server.getSnapshot();
  const { changes } = JSON.parse(decrypt(conn.keys.key, blob, snapshotContext(seq))) as {
    changes: Change[];
  };
  return { seq, changes: changes.filter((c) => isSyncedTable(c.table)) };
}

/** Everything the vault holds: its snapshot (if any) and the changes after it. */
async function downloadAll(conn: Connection): Promise<{ changes: Change[]; lastSeq: number }> {
  for (let attempt = 0; ; attempt++) {
    try {
      const status = await conn.server.status();
      const changes: Change[] = [];
      let after = 0;
      if (status.snapshotSeq > 0) {
        const snapshot = await readSnapshot(conn);
        changes.push(...snapshot.changes);
        after = snapshot.seq;
      }
      for (;;) {
        const page = await conn.server.pull(after);
        for (const remote of page.changes) {
          const change = open(conn.keys, remote);
          if (change) changes.push(change);
          after = remote.seq;
        }
        if (!page.more) break;
      }
      return { changes, lastSeq: after };
    } catch (error) {
      // Another device uploaded a snapshot meanwhile: start over once
      if (attempt === 0 && error instanceof SyncHttpError && error.code === 'snapshot-required') {
        continue;
      }
      throw error;
    }
  }
}

/** Rows that exist after these changes (their last change isn't a delete). */
function liveKeys(changes: Change[]) {
  const last = new Map<string, Change>();
  for (const c of [...changes].sort((x, y) => (x.hlc < y.hlc ? -1 : 1))) {
    last.set(`${c.table}\u0000${c.rowId}`, c);
  }
  return [...last.values()]
    .filter((c) => c.op === 'upsert')
    .map(({ table, rowId }) => ({ table, rowId }));
}

// --- Pairing ------------------------------------------------------------------

const PAIRING_PREFIX = 'budgie-sync:';

/** What the QR holds and "Copy" copies: server address and code together. */
export function pairingText(url: string, code: string): string {
  return `${PAIRING_PREFIX}${url}#${code}`;
}

/** Address and code from a scanned or pasted pairing text; null if it isn't one. */
export function parsePairing(text: string): { url: string; code: string } | null {
  const trimmed = text.trim();
  if (!trimmed.toLowerCase().startsWith(PAIRING_PREFIX)) return null;
  const rest = trimmed.slice(PAIRING_PREFIX.length);
  const hash = rest.lastIndexOf('#');
  if (hash <= 0) return null;
  const code = normalizeSyncCode(rest.slice(hash + 1));
  if (!code) return null;
  return { url: normalizeServerUrl(rest.slice(0, hash)), code };
}

/** Changes made here and not yet sent. */
export async function pendingCount(db: AppDatabase): Promise<number> {
  const rows = (await db.all(
    sql`SELECT (SELECT COUNT(*) FROM sync_pending) + (SELECT COUNT(*) FROM sync_outbox)`,
  )) as unknown[];
  const first = rows[0];
  return Number(Array.isArray(first) ? first[0] : Object.values(first as object)[0]) || 0;
}

/**
 * Whether this device holds data of its own (transactions, recurring rules,
 * budgets): joining then asks how to merge; otherwise it just downloads.
 */
export async function hasOwnData(db: AppDatabase): Promise<boolean> {
  const rows = (await db.all(
    sql`SELECT EXISTS (SELECT 1 FROM transactions) OR EXISTS (SELECT 1 FROM recurring)
          OR EXISTS (SELECT 1 FROM budgets) OR EXISTS (SELECT 1 FROM debts)`,
  )) as unknown[];
  const first = rows[0];
  return Boolean(Number(Array.isArray(first) ? first[0] : Object.values(first as object)[0]));
}

// --- Setting up ---------------------------------------------------------------

/** First device: creates the vault and sends this device's data. Returns the new code. */
export async function createVault(
  db: AppDatabase,
  url: string,
  options: SyncOptions = {},
): Promise<string> {
  const code = generateSyncCode();
  const serverUrl = normalizeServerUrl(url);
  const conn = await connect(db, serverUrl, code, options);
  await conn.server.createVault();
  await startRecording(db);
  await recordAllRows(db);
  await saveConfig(db, { url: serverUrl, code, lastSeq: 0 });
  await syncNow(db, options);
  return code;
}

/** Checks address and code before joining; returns how much the vault holds. */
export async function checkVault(
  db: AppDatabase,
  url: string,
  code: string,
  options: SyncOptions = {},
) {
  const normalized = normalizeSyncCode(code);
  if (!normalized) throw new SyncHttpError(400, 'invalid-code');
  const conn = await connect(db, normalizeServerUrl(url), normalized, options);
  return conn.server.status();
}

/**
 * Another device: joins the vault of the code.
 * - merge: both sides' data, the most recent edit of each field wins;
 * - server: this device's data is replaced by the vault's;
 * - local: the vault's data is replaced by this device's (on every device).
 */
export async function joinVault(
  db: AppDatabase,
  url: string,
  code: string,
  mode: JoinMode,
  options: SyncOptions = {},
): Promise<void> {
  const normalized = normalizeSyncCode(code);
  if (!normalized) throw new SyncHttpError(400, 'invalid-code');
  const serverUrl = normalizeServerUrl(url);
  const now = options.now ?? Date.now;
  const conn = await connect(db, serverUrl, normalized, options);
  const remote = await downloadAll(conn);

  if (mode === 'server') {
    await wipeSyncedData(db);
    await startRecording(db);
    await applyRemoteChanges(db, remote.changes, now(), { includeOwn: true });
  } else if (mode === 'merge') {
    const local = await localRowKeys(db);
    await startRecording(db);
    await recordAllRows(db);
    // Rows both sides have (default categories, cash account, settings,
    // budgets): the vault's version stays. A fresh install would win otherwise.
    await yieldRows(
      db,
      liveKeys(remote.changes).filter((k) => local.has(`${k.table}\u0000${k.rowId}`)),
    );
    await collectLocalChanges(db);
    await applyRemoteChanges(db, remote.changes, now(), { includeOwn: true });
  } else {
    // Dated after everything in the vault, so this device's version wins everywhere
    const latest = Math.max(0, ...remote.changes.map((c) => decodeHlc(c.hlc).ms));
    const at = Math.max(now(), latest + 1);
    const local = await localRowKeys(db);
    const extra = liveKeys(remote.changes).filter((k) => !local.has(`${k.table}\u0000${k.rowId}`));
    await startRecording(db);
    await recordAllRows(db, at);
    await recordDeletes(db, extra, at);
  }
  await saveConfig(db, { url: serverUrl, code: normalized, lastSeq: remote.lastSeq });
  await syncNow(db, options);
}

// --- Syncing ------------------------------------------------------------------

export type SyncResult = { sent: number; received: number; snapshot: boolean };

/**
 * One round: send the changes made here, fetch and merge the others, and
 * upload a snapshot when enough changes piled up. Returns null if sync is off.
 */
export async function syncNow(
  db: AppDatabase,
  options: SyncOptions = {},
): Promise<SyncResult | null> {
  const config = await getConfig(db);
  if (!config) return null;
  const now = options.now ?? Date.now;
  const conn = await connect(db, config.url, config.code, options);
  const result: SyncResult = { sent: 0, received: 0, snapshot: false };

  // 1. Send
  await collectLocalChanges(db);
  for (;;) {
    const outgoing = await pendingChanges(db, PUSH_BATCH);
    if (outgoing.length === 0) break;
    await conn.server.push(outgoing.map((c) => seal(conn.keys, c)));
    await markSent(
      db,
      outgoing.map((c) => c.hlc),
    );
    result.sent += outgoing.length;
  }

  // 2. Receive
  let lastSeq = config.lastSeq;
  let snapshotSeq = 0;
  for (;;) {
    let page;
    try {
      page = await conn.server.pull(lastSeq);
    } catch (error) {
      if (!(error instanceof SyncHttpError) || error.code !== 'snapshot-required') throw error;
      // Too far behind: the older changes are only in the snapshot
      const snapshot = await readSnapshot(conn);
      result.received += await applyRemoteChanges(db, snapshot.changes, now(), {
        includeOwn: true,
      });
      lastSeq = snapshot.seq;
      await setState(db, 'lastSeq', String(lastSeq));
      continue;
    }
    snapshotSeq = page.snapshotSeq;
    const incoming = page.changes.map((c) => open(conn.keys, c)).filter((c) => c !== null);
    result.received += await applyRemoteChanges(db, incoming, now());
    if (page.changes.length) lastSeq = page.changes[page.changes.length - 1].seq;
    await setState(db, 'lastSeq', String(lastSeq));
    if (!page.more) break;
  }

  // 3. Compact: everything up to lastSeq is merged here and nothing is left to send
  if (
    lastSeq > snapshotSeq &&
    (options.forceSnapshot || lastSeq - snapshotSeq >= (options.snapshotEvery ?? SNAPSHOT_EVERY)) &&
    (await pendingChanges(db, 1)).length === 0
  ) {
    const changes = await buildSnapshot(db);
    const blob = encrypt(
      conn.keys.key,
      JSON.stringify({ v: 1, changes }),
      snapshotContext(lastSeq),
    );
    await conn.server.putSnapshot(lastSeq, blob);
    result.snapshot = true;
  }

  await setState(db, 'lastSyncAt', String(now()));
  return result;
}

export async function lastSyncAt(db: AppDatabase): Promise<number | null> {
  const value = await getState(db, 'lastSyncAt');
  return value ? Number(value) : null;
}

// --- Managing -----------------------------------------------------------------

/** This device stops syncing; its data stays. */
export async function disconnect(db: AppDatabase) {
  await stopRecording(db);
  for (const key of ['serverUrl', 'syncCode', 'lastSeq', 'lastSyncAt']) {
    await setState(db, key, null);
  }
}

/**
 * New sync code (e.g. a lost phone): the data moves to a new vault and the
 * old one is deleted. The other devices must enter the new code.
 */
export async function changeCode(db: AppDatabase, options: SyncOptions = {}): Promise<string> {
  const config = await getConfig(db);
  if (!config) throw new Error('Sync is off');
  await syncNow(db, options);
  const old = await connect(db, config.url, config.code, options);
  const code = generateSyncCode();
  const conn = await connect(db, config.url, code, options);
  await conn.server.createVault();
  await old.server.deleteVault();
  // The new vault starts from this device's data, deletes included
  await recordAllRows(db);
  await recordDeletes(db, await tombstoneKeys(db), (options.now ?? Date.now)());
  await saveConfig(db, { url: config.url, code, lastSeq: 0 });
  await syncNow(db, options);
  return code;
}

export async function listDevices(db: AppDatabase, options: SyncOptions = {}) {
  const config = await getConfig(db);
  if (!config) return [];
  const conn = await connect(db, config.url, config.code, options);
  const { devices } = await conn.server.devices();
  return devices.map((d) => ({ ...d, name: readDeviceName(config.code, d.name) }));
}

export async function disconnectDevice(db: AppDatabase, id: string, options: SyncOptions = {}) {
  const config = await getConfig(db);
  if (!config) return;
  const conn = await connect(db, config.url, config.code, options);
  await conn.server.disconnectDevice(id);
}
