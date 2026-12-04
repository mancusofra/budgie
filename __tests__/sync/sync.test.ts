/**
 * Devices syncing end to end: app databases, encryption and the real server
 * code (server/src) on an in-memory SQLite that plays D1, through fetch.
 */
import { eq } from 'drizzle-orm';

import { categories, transactions } from '@/db/schema';
import { createBackup, restoreBackup } from '@/db/backup';
import { seedDatabase } from '@/db/seed';
import { CASH_ACCOUNT_ID } from '@/lib/sync-ids';
import { SyncHttpError } from '@/sync/client';
import { generateSyncCode, normalizeSyncCode } from '@/sync/crypto';
import {
  changeCode,
  checkVault,
  createVault,
  disconnect,
  getConfig,
  hasOwnData,
  joinVault,
  pairingText,
  parsePairing,
  pendingCount,
  listDevices,
  syncNow,
  type SyncOptions,
} from '@/sync/sync';

import { handle } from '../../server/src/api';
import { createD1 } from '../../test-utils/d1-sqlite';
import { createTestDb } from '../../test-utils/db';

const URL = 'sync.example';
let d1: ReturnType<typeof createD1>;
let clock = 1_800_000_000_000;
/** Every body the server received, to check nothing readable reaches it. */
let sent: string[] = [];

const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
  clock += 1000;
  if (typeof init?.body === 'string') sent.push(init.body);
  return handle(new Request(String(input), init), { DB: d1 }, clock);
}) as typeof fetch;

type Device = ReturnType<typeof createTestDb> & { opts: SyncOptions };

async function device(name: string): Promise<Device> {
  const ctx = createTestDb();
  await seedDatabase(ctx.db, { language: 'it', currency: 'EUR' });
  return { ...ctx, opts: { fetch: fetchFn, deviceName: name } };
}

const expense = (d: Device, note: string, amount = 1000) =>
  d.repos.transactions.create({
    type: 'expense',
    amount,
    accountId: CASH_ACCOUNT_ID,
    categoryId: 'cat:food',
    date: new Date(2026, 8, 3, 12),
    note,
  });

const notes = async (d: Device) =>
  (await d.db.select().from(transactions).all()).map((t) => t.note).sort();
const catName = async (d: Device, id: string) =>
  (await d.db.select().from(categories).where(eq(categories.id, id)).get())?.name;

let a: Device;
let b: Device;
beforeEach(async () => {
  d1 = createD1();
  sent = [];
  clock += 10 * 60_000;
  a = await device('Phone');
  b = await device('Laptop');
});
afterEach(() => {
  a.close();
  b.close();
  d1.close();
});

describe('sync codes', () => {
  it('are 32 characters, typed in any form', () => {
    const code = generateSyncCode();
    expect(code).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
    expect(normalizeSyncCode(code.toLowerCase().replace(/-/g, ' '))).toBe(code);
    expect(normalizeSyncCode('too short')).toBeNull();
  });
});

describe('pairing text', () => {
  it('carries address and code, and is read back however it was pasted', () => {
    const code = generateSyncCode();
    const text = pairingText('https://sync.example', code);
    expect(parsePairing(text)).toEqual({ url: 'https://sync.example', code });
    expect(parsePairing(`  ${text.replace(code, code.toLowerCase())}\n`)).toEqual({
      url: 'https://sync.example',
      code,
    });
    expect(parsePairing(`budgie-sync:sync.example/#${code}`)).toEqual({
      url: 'https://sync.example',
      code,
    });
    expect(parsePairing('https://sync.example')).toBeNull();
    expect(parsePairing('budgie-sync:https://sync.example#NOPE')).toBeNull();
  });
});

describe('sync', () => {
  it('a new device joins and both keep editing', async () => {
    await expense(a, 'Pizza');
    const code = await createVault(a.db, URL, a.opts);
    expect(await getConfig(a.db)).toMatchObject({ url: `https://${URL}`, code });

    await expense(b, 'Cinema');
    expect(await checkVault(b.db, URL, code, b.opts)).toMatchObject({
      lastSeq: expect.any(Number),
    });
    await joinVault(b.db, URL, code, 'merge', b.opts);
    await syncNow(a.db, a.opts);
    expect(await notes(a)).toEqual(['Cinema', 'Pizza']);
    expect(await notes(b)).toEqual(['Cinema', 'Pizza']);

    // Normal use: edits on both sides
    await a.repos.categories.update('cat:food', { name: 'Spesa' });
    await expense(b, 'Bar');
    await syncNow(a.db, a.opts);
    await syncNow(b.db, b.opts);
    await syncNow(a.db, a.opts);
    expect(await notes(a)).toEqual(['Bar', 'Cinema', 'Pizza']);
    expect(await catName(b, 'cat:food')).toBe('Spesa');

    // Nothing readable ever reached the server
    const traffic = sent.join('\n');
    for (const secret of ['Pizza', 'Cinema', 'Spesa', 'Phone', 'Laptop', code]) {
      expect(traffic).not.toContain(secret);
    }

    const devices = await listDevices(a.db, a.opts);
    expect(devices.map((d) => d.name).sort()).toEqual(['Laptop', 'Phone']);
  });

  it("a fresh install merging doesn't undo the vault's defaults and settings", async () => {
    await a.repos.categories.update('cat:food', { name: 'Spesa' });
    await a.repos.settings.set('currency', 'USD');
    const code = await createVault(a.db, URL, a.opts);
    // B installed later: its defaults are newer, but the vault's version stays
    await b.repos.categories.update('cat:food', { color: '#123456' });
    await b.repos.settings.set('currency', 'GBP');
    await joinVault(b.db, URL, code, 'merge', b.opts);
    await syncNow(a.db, a.opts);
    expect(await catName(b, 'cat:food')).toBe('Spesa');
    expect(await catName(a, 'cat:food')).toBe('Spesa');
    for (const d of [a, b]) expect(await d.repos.settings.get('currency')).toBe('USD');
  });

  it("joining with the vault's data replaces this device's", async () => {
    await expense(a, 'Pizza');
    const code = await createVault(a.db, URL, a.opts);
    await expense(b, 'Cinema');
    await joinVault(b.db, URL, code, 'server', b.opts);
    await syncNow(a.db, a.opts);
    expect(await notes(b)).toEqual(['Pizza']);
    expect(await notes(a)).toEqual(['Pizza']);
  });

  it("joining with this device's data replaces the vault's everywhere", async () => {
    await expense(a, 'Pizza');
    await a.repos.categories.update('cat:food', { name: 'Spesa' });
    const code = await createVault(a.db, URL, a.opts);
    await expense(b, 'Cinema');
    await joinVault(b.db, URL, code, 'local', b.opts);
    await syncNow(a.db, a.opts);
    expect(await notes(a)).toEqual(['Cinema']);
    expect(await notes(b)).toEqual(['Cinema']);
    expect(await catName(a, 'cat:food')).toBe(await catName(b, 'cat:food'));
    expect(await catName(a, 'cat:food')).not.toBe('Spesa');
  });

  it('a device far behind catches up from the snapshot', async () => {
    const code = await createVault(a.db, URL, a.opts);
    await joinVault(b.db, URL, code, 'merge', b.opts);
    const every = 20;
    for (let i = 0; i <= every; i++) await expense(a, `Spesa ${i}`, i + 1);
    const result = await syncNow(a.db, { ...a.opts, snapshotEvery: every });
    expect(result).toMatchObject({ snapshot: true });
    // Older changes are gone from the server: B gets them from the snapshot
    await d1.prepare('DELETE FROM changes').run();
    await syncNow(b.db, b.opts);
    expect((await notes(b)).length).toBe(every + 1);

    // And a third device joining later too
    const c = await device('Tablet');
    await joinVault(c.db, URL, code, 'merge', c.opts);
    expect((await notes(c)).length).toBe(every + 1);
    c.close();
  });

  it('a deleted transaction is deleted everywhere', async () => {
    const pizza = await expense(a, 'Pizza');
    const code = await createVault(a.db, URL, a.opts);
    await joinVault(b.db, URL, code, 'merge', b.opts);
    await b.repos.transactions.remove(pizza.id);
    await syncNow(b.db, b.opts);
    await syncNow(a.db, a.opts);
    expect(await notes(a)).toEqual([]);
  });

  it('a new code moves the data and locks out the old one', async () => {
    const pizza = await expense(a, 'Pizza');
    await expense(a, 'Cinema');
    const oldCode = await createVault(a.db, URL, a.opts);
    await a.repos.transactions.remove(pizza.id);
    const newCode = await changeCode(a.db, a.opts);
    expect(newCode).not.toBe(oldCode);

    // The old code no longer works
    await joinVault(b.db, URL, oldCode, 'merge', b.opts).catch((e) => {
      expect(e).toBeInstanceOf(SyncHttpError);
      expect((e as SyncHttpError).code).toBe('vault-not-found');
    });
    expect(await getConfig(b.db)).toBeNull();

    // The new one brings the data, deletes included
    await expense(b, 'Pizza'); // a different row with the same note
    await joinVault(b.db, URL, newCode, 'server', b.opts);
    expect(await notes(b)).toEqual(['Cinema']);
  });

  it('a wrong code is rejected and a disconnected device stops syncing', async () => {
    await createVault(a.db, URL, a.opts);
    await expect(checkVault(b.db, URL, generateSyncCode(), b.opts)).rejects.toMatchObject({
      code: 'vault-not-found',
    });
    await disconnect(a.db);
    expect(await syncNow(a.db, a.opts)).toBeNull();
  });

  it('knows whether this device has data of its own and what is waiting', async () => {
    expect(await hasOwnData(a.db)).toBe(false); // defaults only
    await expense(a, 'Pizza');
    expect(await hasOwnData(a.db)).toBe(true);
    expect(await pendingCount(a.db)).toBe(0); // sync off: nothing recorded
    await createVault(a.db, URL, a.opts);
    expect(await pendingCount(a.db)).toBe(0);
    await expense(a, 'Bar');
    expect(await pendingCount(a.db)).toBe(1);
  });

  it('a backup restored and sent to all replaces the data everywhere', async () => {
    await expense(a, 'Pizza');
    const backup = await createBackup(a.db);
    const code = await createVault(a.db, URL, a.opts);
    await joinVault(b.db, URL, code, 'merge', b.opts);
    await expense(b, 'Cinema');
    await a.repos.categories.update('cat:food', { name: 'Spesa' });
    await syncNow(b.db, b.opts);
    await syncNow(a.db, a.opts);
    expect(await notes(a)).toEqual(['Cinema', 'Pizza']);

    await restoreBackup(a.db, backup);
    expect(await syncNow(a.db, { ...a.opts, forceSnapshot: true })).toMatchObject({
      snapshot: true,
    });
    await syncNow(b.db, b.opts);
    expect(await notes(b)).toEqual(['Pizza']);
    expect(await catName(b, 'cat:food')).toBe(await catName(a, 'cat:food'));
    expect(await catName(b, 'cat:food')).not.toBe('Spesa');
  });

  it('debts travel between devices, repayments and deletes included', async () => {
    const code = await createVault(a.db, URL, a.opts);
    await joinVault(b.db, URL, code, 'merge', b.opts);
    const loan = await a.repos.debts.create({
      direction: 'owed',
      person: 'Marco',
      amount: 5000,
      date: new Date(2026, 10, 3),
    });
    await syncNow(a.db, a.opts);
    await syncNow(b.db, b.opts);
    expect(await b.repos.debts.getById(loan.id)).toMatchObject({ person: 'Marco', repaid: 0 });

    await b.repos.debts.repay(loan.id, 2000);
    await syncNow(b.db, b.opts);
    await syncNow(a.db, a.opts);
    expect(await a.repos.debts.getById(loan.id)).toMatchObject({ repaid: 2000, settledAt: null });
    expect(sent.join('\n')).not.toContain('Marco');

    await a.repos.debts.remove(loan.id);
    await syncNow(a.db, a.opts);
    await syncNow(b.db, b.opts);
    expect(await b.repos.debts.all()).toEqual([]);
  });
});
