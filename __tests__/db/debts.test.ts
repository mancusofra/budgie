/**
 * "Crediti e debiti": money lent and borrowed, kept apart from accounts.
 */
import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { groupByPerson, remainingOf } from '@/db/repositories';
import { transactions } from '@/db/schema';
import { seedDatabase } from '@/db/seed';
import { totalsOf } from '@/features/debts/hooks';

import { createTestDb } from '../../test-utils/db';

let ctx: ReturnType<typeof createTestDb>;
const day = (d: number) => new Date(2026, 10, d, 12);

beforeEach(async () => {
  ctx = createTestDb();
  await seedDatabase(ctx.db, { language: 'it', currency: 'EUR' });
});
afterEach(() => ctx.close());

const lend = (person: string, amount: number, d = 1, note?: string) =>
  ctx.repos.debts.create({ direction: 'owed', person, amount, date: day(d), note });

describe('debts', () => {
  it('groups open items by person, whatever the case, biggest first', async () => {
    await lend('Marco', 12000, 12, 'Affitto');
    await lend(' marco ', 4000, 20, 'Benzina');
    await lend('Giulia', 4500, 28);
    await ctx.repos.debts.create({ direction: 'owe', person: 'Sara', amount: 4000, date: day(1) });

    const people = groupByPerson(await ctx.repos.debts.listOpen('owed'));
    expect(people.map((p) => [p.person, p.remaining, p.items.length])).toEqual([
      ['Marco', 16000, 2],
      ['Giulia', 4500, 1],
    ]);
    expect(totalsOf(await ctx.repos.debts.all())).toEqual({ owed: 20500, owe: 4000 });
  });

  it('partial repayments pay off the oldest items first and close them', async () => {
    const rent = await lend('Marco', 12000, 12);
    const fuel = await lend('Marco', 4000, 20);
    const now = day(25);
    expect(await ctx.repos.debts.repayPerson('owed', 'MARCO', 13000, now)).toBe(0);

    const r = await ctx.repos.debts.getById(rent.id);
    const f = await ctx.repos.debts.getById(fuel.id);
    expect(r).toMatchObject({ repaid: 12000, settledAt: now });
    expect(f).toMatchObject({ repaid: 1000, settledAt: null });
    expect(remainingOf(f!)).toBe(3000);
    // More than what's left: the rest is reported back
    expect(await ctx.repos.debts.repayPerson('owed', 'Marco', 5000, now)).toBe(2000);
    expect(await ctx.repos.debts.listOpen('owed')).toEqual([]);
    expect((await ctx.repos.debts.listSettled('owed')).length).toBe(2);
  });

  it('settles, reopens, edits and deletes', async () => {
    const a = await lend('Luca', 3500);
    await ctx.repos.debts.repay(a.id, 500);
    await ctx.repos.debts.settlePerson('owed', 'luca', day(5));
    expect(await ctx.repos.debts.getById(a.id)).toMatchObject({ repaid: 3500, settledAt: day(5) });

    await ctx.repos.debts.reopen(a.id);
    expect(await ctx.repos.debts.getById(a.id)).toMatchObject({ repaid: 0, settledAt: null });

    // A smaller amount than what was repaid closes it
    await ctx.repos.debts.repay(a.id, 2000);
    await ctx.repos.debts.update(a.id, { amount: 1500, note: '  Concerto ' }, day(6));
    expect(await ctx.repos.debts.getById(a.id)).toMatchObject({
      amount: 1500,
      repaid: 1500,
      note: 'Concerto',
      settledAt: day(6),
    });
    // A bigger one reopens it
    await ctx.repos.debts.update(a.id, { amount: 5000 });
    expect(await ctx.repos.debts.getById(a.id)).toMatchObject({ repaid: 1500, settledAt: null });

    await ctx.repos.debts.remove(a.id);
    expect(await ctx.repos.debts.all()).toEqual([]);
  });

  it('never touches the accounts', async () => {
    const a = await lend('Marco', 10000);
    await ctx.repos.debts.repay(a.id, 10000);
    expect(await ctx.db.select().from(transactions).all()).toEqual([]);
  });

  it('are in backups, and older backups restore without them', async () => {
    await lend('Marco', 10000, 3, 'Pranzo');
    const backup = parseBackup(JSON.stringify(await createBackup(ctx.db)));
    expect(backup.data.debts).toHaveLength(1);

    await ctx.repos.debts.remove((await ctx.repos.debts.all())[0].id);
    await restoreBackup(ctx.db, backup);
    expect(await ctx.repos.debts.all()).toMatchObject([{ person: 'Marco', note: 'Pranzo' }]);

    const old = { ...backup, version: 3, data: { ...backup.data } } as Record<string, unknown> & {
      data: Record<string, unknown>;
    };
    delete old.data.debts;
    await restoreBackup(ctx.db, parseBackup(JSON.stringify(old)));
    expect(await ctx.repos.debts.all()).toEqual([]);
  });
});
