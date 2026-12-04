/**
 * Two devices (two in-memory databases) exchanging changes through a list
 * that plays the server: the merge rules from the sync design.
 */
import { eq, sql } from 'drizzle-orm';

import { categories, settings, syncOutbox, transactions } from '@/db/schema';
import { seedDatabase } from '@/db/seed';
import {
  applyRemoteChanges,
  collectLocalChanges,
  markSent,
  pendingChanges,
  startRecording,
  type Change,
} from '@/sync/engine';
import { SYNCED_TABLES } from '@/sync/tables';
import { CASH_ACCOUNT_ID } from '@/lib/sync-ids';

import { createTestDb } from '../../test-utils/db';

type Device = ReturnType<typeof createTestDb> & { seen: number };

const server: Change[] = [];

async function device(): Promise<Device> {
  const ctx = createTestDb();
  await seedDatabase(ctx.db, { language: 'it', currency: 'EUR' });
  await startRecording(ctx.db);
  return { ...ctx, seen: 0 };
}

/** One sync round: push local changes, pull the others. */
async function sync(d: Device) {
  await collectLocalChanges(d.db);
  const outgoing = await pendingChanges(d.db);
  server.push(...outgoing);
  await markSent(
    d.db,
    outgoing.map((c) => c.hlc),
  );
  const incoming = server.slice(d.seen);
  d.seen = server.length;
  return applyRemoteChanges(d.db, incoming);
}

/** Pretends the writes recorded so far happened at a given time (ms). */
const at = (d: Device, ms: number) => d.db.update(syncOutbox).set({ changedAt: ms });

const day = (n: number) => new Date(2026, 8, n, 12);

let a: Device;
let b: Device;
beforeEach(async () => {
  server.length = 0;
  a = await device();
  b = await device();
});
afterEach(() => {
  a.close();
  b.close();
});

const tx = (d: Device, id: string) =>
  d.db.select().from(transactions).where(eq(transactions.id, id)).get();
const cat = (d: Device, id: string) =>
  d.db.select().from(categories).where(eq(categories.id, id)).get();

describe('sync engine', () => {
  it('the outbox triggers cover every column of the synced tables', async () => {
    for (const [table, { columns }] of Object.entries(SYNCED_TABLES)) {
      const info = (await a.db.all(sql.raw(`PRAGMA table_info(${table})`))) as { name: string }[];
      expect(info.map((c) => c.name).sort()).toEqual([...columns].sort());
    }
  });

  it('records nothing while sync is off', async () => {
    const off = createTestDb();
    await seedDatabase(off.db, { language: 'it', currency: 'EUR' });
    await off.repos.categories.update('cat:food', { color: '#000000' });
    expect(await off.db.select().from(syncOutbox).all()).toEqual([]);
    off.close();
  });

  it('a transaction added on one device appears on the other', async () => {
    const pizza = await a.repos.transactions.create({
      type: 'expense',
      amount: 1200,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:restaurants',
      date: day(3),
      note: 'Pizza',
    });
    await sync(a);
    expect(await sync(b)).toBe(1);
    expect(await tx(b, pizza.id)).toMatchObject({ amount: 1200, note: 'Pizza' });
    // Applying it didn't record it again on B
    expect(await pendingChanges(b.db)).toEqual([]);
    await collectLocalChanges(b.db);
    expect(await pendingChanges(b.db)).toEqual([]);
  });

  it('different fields changed on two devices are both kept', async () => {
    await a.repos.categories.update('cat:restaurants', { color: '#FF0000' });
    await b.repos.categories.update('cat:restaurants', { name: 'Pizzerie' });
    await sync(a);
    await sync(b);
    await sync(a);
    for (const d of [a, b]) {
      expect(await cat(d, 'cat:restaurants')).toMatchObject({ color: '#FF0000', name: 'Pizzerie' });
    }
  });

  it('the same field changed on two devices: the later change wins on both', async () => {
    const pizza = await a.repos.transactions.create({
      type: 'expense',
      amount: 1200,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:restaurants',
      date: day(3),
    });
    await sync(a);
    await sync(b);

    await b.repos.transactions.update(pizza.id, { amount: 1300 });
    await at(b, Date.now() + 2_000); // B's edit is the later one…
    await a.repos.transactions.update(pizza.id, { amount: 1400 });
    await at(a, Date.now() + 1_000); // …even though A syncs after it
    await sync(b);
    await sync(a);
    await sync(b);
    expect((await tx(a, pizza.id))?.amount).toBe(1300);
    expect((await tx(b, pizza.id))?.amount).toBe(1300);
  });

  it('a delete wins over an edit made on another device', async () => {
    const pizza = await a.repos.transactions.create({
      type: 'expense',
      amount: 1200,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:restaurants',
      date: day(3),
    });
    await sync(a);
    await sync(b);

    await a.repos.transactions.remove(pizza.id);
    await b.repos.transactions.update(pizza.id, { note: 'with friends' });
    await at(b, Date.now() + 5_000); // even if the edit is later
    await sync(b);
    await sync(a);
    await sync(b);
    expect(await tx(a, pizza.id)).toBeUndefined();
    expect(await tx(b, pizza.id)).toBeUndefined();
  });

  it('a recurring occurrence logged on both devices stays one transaction', async () => {
    const rule = await a.repos.recurring.create({
      type: 'expense',
      amount: 80000,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:home',
      frequency: 'month',
      interval: 1,
      startDate: day(1),
    });
    await sync(a);
    await sync(b);
    await a.repos.recurring.materialize(new Date(2026, 8, 2));
    await b.repos.recurring.materialize(new Date(2026, 8, 2));
    await sync(a);
    await sync(b);
    await sync(a);
    for (const d of [a, b]) {
      const logged = (await d.repos.transactions.list()).filter((t) => t.recurringId === rule.id);
      expect(logged).toHaveLength(1);
    }
  });

  it('shares only the shared settings', async () => {
    await a.repos.settings.set('currency', 'CHF');
    await a.repos.settings.set('theme', 'dark');
    await a.repos.settings.set('groupShares', [60, 20, 20]);
    await sync(a);
    await sync(b);
    expect(await b.repos.settings.get('currency')).toBe('CHF');
    expect(await b.repos.settings.get('groupShares')).toEqual([60, 20, 20]);
    expect(await b.repos.settings.get('theme')).toBeUndefined();
    const sent = await b.db.select().from(settings).where(eq(settings.key, 'seedVersion')).get();
    expect(sent).toBeDefined(); // its own, untouched
  });

  it('a category deleted on one device while used on the other: the use stays, uncategorized', async () => {
    const mine = await a.repos.categories.create({
      name: 'Hobby',
      type: 'expense',
      icon: 'star',
      color: '#123456',
    });
    await sync(a);
    await sync(b);
    await a.repos.categories.remove(mine.id); // no transactions on A
    const kit = await b.repos.transactions.create({
      type: 'expense',
      amount: 900,
      accountId: CASH_ACCOUNT_ID,
      categoryId: mine.id,
      date: day(5),
    });
    await sync(b);
    await sync(a);
    await sync(b);
    for (const d of [a, b]) {
      expect(await cat(d, mine.id)).toBeUndefined();
      expect(await tx(d, kit.id)).toMatchObject({ amount: 900, categoryId: null });
      expect(await d.db.all(sql`PRAGMA foreign_key_check`)).toEqual([]);
    }
  });

  it('a third device joining later gets the same data', async () => {
    await a.repos.categories.update('cat:food', { name: 'Spesa' });
    const t = await b.repos.transactions.create({
      type: 'expense',
      amount: 500,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:food',
      date: day(6),
    });
    await sync(a);
    await sync(b);
    const c = await device();
    await sync(c);
    expect((await cat(c, 'cat:food'))?.name).toBe('Spesa');
    expect((await tx(c, t.id))?.amount).toBe(500);
    c.close();
  });
});
