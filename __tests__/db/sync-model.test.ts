import { eq, sql } from 'drizzle-orm';

import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { accounts, budgets, categories, syncTombstones, transactions } from '@/db/schema';
import { resetDatabase, SEED_VERSION, seedDatabase } from '@/db/seed';
import {
  budgetId,
  CASH_ACCOUNT_ID,
  defaultCategoryId,
  occurrenceId,
  SAVINGS_CATEGORY_ID,
} from '@/lib/sync-ids';

import { createTestDb } from '../../test-utils/db';

const opts = { language: 'it', currency: 'EUR' };
const day = (d: number) => new Date(2026, 8, d, 12);

describe('sync data model: fixed ids', () => {
  it('a new install uses the fixed ids for default categories and Cash', async () => {
    const { db, repos, close } = createTestDb();
    await seedDatabase(db, opts);
    const food = await repos.categories.getById(defaultCategoryId('food'));
    expect(food?.name).toBe('Cibo');
    expect(await repos.categories.getById(defaultCategoryId('other-income'))).toBeDefined();
    expect((await repos.accounts.getById(CASH_ACCOUNT_ID))?.name).toBe('Contanti');
    expect(await seedDatabase(db, opts)).toBe(false);
    close();
  });

  it('v3 → v4 renames the seed defaults and Cash, moving every reference', async () => {
    const { db, repos, close } = createTestDb();
    await seedDatabase(db, opts);
    // Simulate an install made before v4: random ids everywhere
    await db.run(sql`PRAGMA foreign_keys = OFF`);
    await db.run(sql`UPDATE categories SET id = 'old-' || id`);
    await db.run(sql`UPDATE accounts SET id = 'old-cash'`);
    await db.run(sql`PRAGMA foreign_keys = ON`);
    await repos.settings.set('seedVersion', 3);

    const bank = await repos.accounts.create({ name: 'Banca', currency: 'EUR' });
    const mine = await repos.categories.create({
      name: 'Mia',
      type: 'expense',
      icon: 'food-apple', // same icon as Food, but not part of the seed batch
      color: '#123456',
    });
    const add = (categoryId: string, accountId: string, toAccountId?: string) =>
      repos.transactions.create({
        type: toAccountId ? 'transfer' : 'expense',
        amount: 100,
        accountId,
        toAccountId,
        categoryId: toAccountId ? undefined : categoryId,
        date: day(3),
      });
    const pizza = await add('old-cat:restaurants', 'old-cash');
    const own = await add(mine.id, 'old-cash');
    const transfer = await add('', bank.id, 'old-cash');
    await repos.budgets.set({ month: '2026-09', categoryId: 'old-cat:food', amount: 5000 });

    expect(await seedDatabase(db, opts)).toBe(true);
    expect(await repos.settings.get('seedVersion')).toBe(SEED_VERSION);

    expect(await repos.categories.getById('old-cat:food')).toBeUndefined();
    expect((await repos.categories.getById('cat:food'))?.name).toBe('Cibo');
    expect((await repos.categories.getById(mine.id))?.name).toBe('Mia');
    expect((await repos.transactions.getById(pizza.id))?.categoryId).toBe('cat:restaurants');
    expect((await repos.transactions.getById(own.id))?.categoryId).toBe(mine.id);
    expect((await repos.transactions.getById(pizza.id))?.accountId).toBe(CASH_ACCOUNT_ID);
    expect((await repos.transactions.getById(transfer.id))?.toAccountId).toBe(CASH_ACCOUNT_ID);
    const [budget] = await db.select().from(budgets).all();
    expect(budget.categoryId).toBe('cat:food');
    // Foreign keys still hold
    expect(await db.all(sql`PRAGMA foreign_key_check`)).toEqual([]);
    close();
  });

  it('the Investments category created by groups has its fixed id', async () => {
    const { repos, close } = createTestDb();
    const savings = await repos.categories.ensureSavingsCategory('Investimenti');
    expect(savings.id).toBe(SAVINGS_CATEGORY_ID);
    close();
  });

  it('budgets have one id per month and category', async () => {
    const { db, repos, close } = createTestDb();
    await seedDatabase(db, opts);
    await repos.budgets.set({ month: '2026-09', categoryId: null, amount: 100000 });
    await repos.budgets.set({ month: '2026-09', categoryId: 'cat:food', amount: 20000 });
    // Changing October copies September's budgets, with October's ids
    await repos.budgets.set({ month: '2026-10', categoryId: null, amount: 90000 });
    const all = await db.select().from(budgets).all();
    expect(all.map((b) => b.id).sort()).toEqual(
      [
        budgetId('2026-09', null),
        budgetId('2026-09', 'cat:food'),
        budgetId('2026-10', null),
        budgetId('2026-10', 'cat:food'),
      ].sort(),
    );
    close();
  });

  it('a recurring occurrence has the same id on every device and is logged once', async () => {
    const { db, repos, close } = createTestDb();
    await seedDatabase(db, opts);
    const rule = await repos.recurring.create({
      type: 'expense',
      amount: 80000,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:home',
      frequency: 'month',
      interval: 1,
      startDate: day(1),
    });
    expect(await repos.recurring.materialize(new Date(2026, 9, 2))).toBe(2);
    const ids = (await repos.transactions.list()).map((t) => t.id).sort();
    expect(ids).toEqual([
      occurrenceId(rule.id, day(1)),
      occurrenceId(rule.id, new Date(2026, 9, 1)),
    ]);

    // Another device logged the same occurrences and they arrived by sync:
    // logging them here again doesn't duplicate them
    await db.run(sql`UPDATE recurring SET count = 0`);
    await repos.recurring.materialize(new Date(2026, 9, 2));
    expect(await repos.transactions.list()).toHaveLength(2);
    close();
  });
});

describe('sync data model: updated_at and tombstones', () => {
  it('updated_at is set on insert and on every update', async () => {
    const { db, repos, close } = createTestDb();
    await seedDatabase(db, opts);
    const before = await db.select().from(categories).where(eq(categories.id, 'cat:food')).get();
    expect(before!.updatedAt.getTime()).toBeGreaterThan(0);

    await db.run(sql`UPDATE categories SET updated_at = 1 WHERE id = 'cat:food'`);
    await repos.categories.update('cat:food', { color: '#000000' });
    const after = await db.select().from(categories).where(eq(categories.id, 'cat:food')).get();
    expect(after!.updatedAt.getTime()).toBeGreaterThan(1);

    // A write that sets updated_at itself (the future sync engine) keeps it
    await db
      .update(categories)
      .set({ color: '#111111', updatedAt: new Date(42) })
      .where(eq(categories.id, 'cat:food'));
    const explicit = await db.select().from(categories).where(eq(categories.id, 'cat:food')).get();
    expect(explicit!.updatedAt.getTime()).toBe(42);
    close();
  });

  it('a delete leaves a tombstone; inserting the id again removes it', async () => {
    const { db, repos, close } = createTestDb();
    await seedDatabase(db, opts);
    const tx = await repos.transactions.create({
      type: 'expense',
      amount: 500,
      accountId: CASH_ACCOUNT_ID,
      categoryId: 'cat:food',
      date: day(4),
    });
    await repos.transactions.remove(tx.id);
    const stones = await db.select().from(syncTombstones).all();
    expect(stones).toEqual([expect.objectContaining({ tableName: 'transactions', rowId: tx.id })]);

    await db.insert(transactions).values({ ...tx, updatedAt: new Date() });
    expect(await db.select().from(syncTombstones).all()).toEqual([]);
    close();
  });

  it('restore and reset leave no tombstones and keep the fixed ids', async () => {
    const source = createTestDb();
    await seedDatabase(source.db, opts);
    const backup = await createBackup(source.db);
    // A backup made before v4: random ids, no updatedAt
    const legacy = JSON.parse(JSON.stringify(backup));
    legacy.version = 3;
    for (const c of legacy.data.categories) {
      c.id = `old-${c.id}`;
      delete c.updatedAt;
    }
    for (const a of legacy.data.accounts) {
      a.id = 'old-cash';
      delete a.updatedAt;
    }

    const target = createTestDb();
    await seedDatabase(target.db, opts);
    await restoreBackup(target.db, parseBackup(JSON.stringify(legacy)));
    expect(await target.db.select().from(syncTombstones).all()).toEqual([]);
    expect(await target.repos.categories.getById('cat:food')).toBeDefined();
    expect(
      await target.db.select().from(accounts).where(eq(accounts.id, CASH_ACCOUNT_ID)).get(),
    ).toBeDefined();

    await resetDatabase(target.db, opts);
    expect(await target.db.select().from(syncTombstones).all()).toEqual([]);
    source.close();
    target.close();
  });
});
