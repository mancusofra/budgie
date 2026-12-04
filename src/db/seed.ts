import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { CASH_ACCOUNT_ID, defaultCategoryId, SAVINGS_CATEGORY_ID } from '@/lib/sync-ids';

import { SAVINGS_CATEGORY } from './repositories/categories';
import type { SettingKey } from './repositories/settings';
import {
  accounts,
  budgetMonths,
  budgets,
  categories,
  recurring,
  settings,
  syncTombstones,
  transactions,
  type Category,
  type CategoryType,
  type SpendingGroup,
} from './schema';
import { inTransaction, type Tx } from './transaction';
import type { AppDatabase } from './types';

/**
 * Increase when the default data changes.
 * v2: more muted category palette.
 * v3: spending groups assigned to expense categories.
 * v4: fixed ids (same on every device) for default categories and the Cash account.
 */
export const SEED_VERSION = 4;

type Language = 'it' | 'en';

type DefaultCategory = {
  /** Colors used by previous versions of the seed, updated if unchanged. */
  legacyColors?: string[];
  key: string;
  type: CategoryType;
  /** Spending group (expense categories only). */
  group?: SpendingGroup;
  icon: string;
  color: string;
  name: Record<Language, string>;
};

// Icons: MaterialCommunityIcons names (@expo/vector-icons)
export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  {
    key: 'food',
    group: 'need',
    legacyColors: ['#43A047'],
    type: 'expense',
    icon: 'food-apple',
    color: '#6E9E7B',
    name: { it: 'Cibo', en: 'Food' },
  },
  {
    key: 'home',
    group: 'need',
    legacyColors: ['#8D6E63'],
    type: 'expense',
    icon: 'home',
    color: '#9C8878',
    name: { it: 'Casa', en: 'House' },
  },
  {
    key: 'transport',
    group: 'need',
    legacyColors: ['#1E88E5'],
    type: 'expense',
    icon: 'bus',
    color: '#6887AB',
    name: { it: 'Trasporti', en: 'Transport' },
  },
  {
    key: 'car',
    group: 'need',
    legacyColors: ['#3949AB'],
    type: 'expense',
    icon: 'car',
    color: '#626F96',
    name: { it: 'Auto', en: 'Car' },
  },
  {
    key: 'bills',
    group: 'need',
    legacyColors: ['#FDD835'],
    type: 'expense',
    icon: 'flash',
    color: '#C4A35E',
    name: { it: 'Bollette', en: 'Bills' },
  },
  {
    key: 'health',
    group: 'need',
    legacyColors: ['#E53935'],
    type: 'expense',
    icon: 'hospital-box',
    color: '#BF6B66',
    name: { it: 'Salute', en: 'Health' },
  },
  {
    key: 'entertainment',
    group: 'want',
    legacyColors: ['#8E24AA'],
    type: 'expense',
    icon: 'gamepad-variant',
    color: '#8B7BAA',
    name: { it: 'Svago', en: 'Entertainment' },
  },
  {
    key: 'restaurants',
    group: 'want',
    legacyColors: ['#FB8C00'],
    type: 'expense',
    icon: 'silverware-fork-knife',
    color: '#C98B5E',
    name: { it: 'Ristoranti', en: 'Eating out' },
  },
  {
    key: 'clothes',
    group: 'want',
    legacyColors: ['#D81B60'],
    type: 'expense',
    icon: 'tshirt-crew',
    color: '#B07189',
    name: { it: 'Abbigliamento', en: 'Clothes' },
  },
  {
    key: 'gifts',
    group: 'want',
    legacyColors: ['#F4511E'],
    type: 'expense',
    icon: 'gift',
    color: '#C47F68',
    name: { it: 'Regali', en: 'Gifts' },
  },
  {
    key: 'sports',
    group: 'want',
    legacyColors: ['#00ACC1'],
    type: 'expense',
    icon: 'basketball',
    color: '#5E9AA3',
    name: { it: 'Sport', en: 'Sports' },
  },
  {
    key: 'pets',
    group: 'need',
    legacyColors: ['#6D4C41'],
    type: 'expense',
    icon: 'paw',
    color: '#8A7766',
    name: { it: 'Animali', en: 'Pets' },
  },
  {
    key: 'toiletry',
    group: 'need',
    legacyColors: ['#26A69A'],
    type: 'expense',
    icon: 'toothbrush',
    color: '#6EA398',
    name: { it: 'Igiene', en: 'Toiletry' },
  },
  {
    key: 'communications',
    group: 'need',
    legacyColors: ['#5E35B1'],
    type: 'expense',
    icon: 'cellphone',
    color: '#7A7DB0',
    name: { it: 'Comunicazioni', en: 'Communications' },
  },
  {
    key: 'taxi',
    group: 'want',
    legacyColors: ['#FFB300'],
    type: 'expense',
    icon: 'taxi',
    color: '#C9A961',
    name: { it: 'Taxi', en: 'Taxi' },
  },
  {
    key: 'other-expense',
    group: 'want',
    legacyColors: ['#757575'],
    type: 'expense',
    icon: 'dots-horizontal',
    color: '#8E8E93',
    name: { it: 'Altro', en: 'Other' },
  },
  {
    key: 'salary',
    legacyColors: ['#2E7D32'],
    type: 'income',
    icon: 'cash',
    color: '#5E9A77',
    name: { it: 'Stipendio', en: 'Salary' },
  },
  {
    key: 'savings',
    legacyColors: ['#00897B'],
    type: 'income',
    icon: 'piggy-bank',
    color: '#4F9690',
    name: { it: 'Risparmi', en: 'Savings' },
  },
  {
    key: 'gifts-income',
    legacyColors: ['#F4511E'],
    type: 'income',
    icon: 'gift',
    color: '#C47F68',
    name: { it: 'Regali', en: 'Gifts' },
  },
  {
    key: 'other-income',
    legacyColors: ['#757575'],
    type: 'income',
    icon: 'dots-horizontal',
    color: '#8E8E93',
    name: { it: 'Altro', en: 'Other' },
  },
];

export type SeedOptions = { language: string; currency: string };

const CASH_COLOR = '#6E9E7B';
const LEGACY_CASH_COLORS = ['#43A047'];

/**
 * Fills the DB on first launch with categories, a "Cash" account and base settings.
 * On existing DBs it only applies the updates of later versions.
 *
 * Everything happens in a single transaction (version read included), and
 * transactions are queued: two close calls, e.g. effects run twice in
 * development, cannot interleave and insert the default data twice.
 */
export async function seedDatabase(db: AppDatabase, { language, currency }: SeedOptions) {
  return inTransaction(db, async (tx) => {
    const row = await tx.select().from(settings).where(eq(settings.key, 'seedVersion')).get();
    const current: number = row ? JSON.parse(row.value) : 0;
    if (current >= SEED_VERSION) return false;

    if (current === 0) {
      await insertDefaults(tx, language, currency);
      await setSetting(tx, 'currency', currency);
    } else {
      if (current < 2) await recolorDefaults(tx);
      if (current < 3) await assignDefaultGroups(tx);
      if (current < 4) await assignFixedIds(tx);
    }
    await setSetting(tx, 'seedVersion', SEED_VERSION);
    return true;
  });
}

/** Deletes all data and applies the seed again (development only). */
export async function resetDatabase(db: AppDatabase, options: SeedOptions) {
  await inTransaction(db, async (tx) => {
    await tx.delete(transactions).run();
    await tx.delete(recurring).run();
    await tx.delete(budgets).run();
    await tx.delete(budgetMonths).run();
    await tx.delete(categories).run();
    await tx.delete(accounts).run();
    await tx.delete(settings).run();
    // Nothing deleted to sync: the data starts over
    await tx.delete(syncTombstones).run();
  });
  return seedDatabase(db, options);
}

async function setSetting(tx: Tx, key: SettingKey, value: unknown) {
  const json = JSON.stringify(value);
  await tx
    .insert(settings)
    .values({ key, value: json })
    .onConflictDoUpdate({ target: settings.key, set: { value: json } })
    .run();
}

async function insertDefaults(tx: Tx, language: string, currency: string) {
  const lang: Language = language.startsWith('it') ? 'it' : 'en';
  const now = new Date();
  const sortByType: Record<CategoryType, number> = { expense: 0, income: 0 };

  const categoryRows: Category[] = DEFAULT_CATEGORIES.map((c) => ({
    id: defaultCategoryId(c.key),
    name: c.name[lang],
    type: c.type,
    spendingGroup: c.type === 'expense' ? (c.group ?? 'need') : null,
    icon: c.icon,
    color: c.color,
    sortOrder: sortByType[c.type]++,
    archived: false,
    createdAt: now,
    updatedAt: now,
  }));

  await tx.insert(categories).values(categoryRows).run();
  await tx
    .insert(accounts)
    .values({
      id: CASH_ACCOUNT_ID,
      name: lang === 'it' ? 'Contanti' : 'Cash',
      currency,
      icon: 'cash',
      color: CASH_COLOR,
      createdAt: now,
    })
    .run();
}

/** v2: new palette. Updates only colors still at their default value. */
async function recolorDefaults(tx: Tx) {
  for (const c of DEFAULT_CATEGORIES) {
    if (!c.legacyColors?.length) continue;
    await tx
      .update(categories)
      .set({ color: c.color })
      .where(and(eq(categories.type, c.type), inArray(categories.color, c.legacyColors)))
      .run();
  }
  await tx
    .update(accounts)
    .set({ color: CASH_COLOR })
    .where(inArray(accounts.color, LEGACY_CASH_COLORS))
    .run();
}

/**
 * Default group of an expense category: the seed's group for a default
 * category (recognized by its icon, unique among default expense categories),
 * otherwise "need".
 */
export function defaultGroupForIcon(icon: string): SpendingGroup {
  return DEFAULT_CATEGORIES.find((c) => c.type === 'expense' && c.icon === icon)?.group ?? 'need';
}

/**
 * v3: gives every expense category without a group its default one (also
 * used after restoring a backup made before groups existed).
 */
export async function assignDefaultGroups(tx: Tx) {
  const rows = await tx
    .select({ id: categories.id, icon: categories.icon })
    .from(categories)
    .where(and(eq(categories.type, 'expense'), isNull(categories.spendingGroup)))
    .all();
  for (const row of rows) {
    await tx
      .update(categories)
      .set({ spendingGroup: defaultGroupForIcon(row.icon) })
      .where(eq(categories.id, row.id))
      .run();
  }
}

/**
 * v4 (also after restoring an older backup): gives the default categories,
 * the "Investments" category and the Cash account their fixed ids, so the
 * same data on two devices is the same rows once they sync. Only rows that
 * are certainly the defaults are renamed: those created together by the
 * first-launch seed (same creation time) with the default icon and type, one
 * match per default. References (transactions, recurring, budgets) follow.
 */
export async function assignFixedIds(tx: Tx) {
  // References are checked at commit, after both the row and its users moved
  await tx.run(sql`PRAGMA defer_foreign_keys = ON`);

  const cats = await tx.select().from(categories).all();
  const taken = new Set(cats.map((c) => c.id));
  const seedTime = Math.min(...cats.map((c) => c.createdAt.getTime()));
  const renames: [string, string][] = [];
  for (const d of DEFAULT_CATEGORIES) {
    const target = defaultCategoryId(d.key);
    const matches = cats.filter(
      (c) => c.createdAt.getTime() === seedTime && c.type === d.type && c.icon === d.icon,
    );
    if (matches.length === 1 && !taken.has(target)) renames.push([matches[0].id, target]);
  }
  const savings = cats.filter(
    (c) => c.type === 'expense' && c.spendingGroup === 'save' && c.icon === SAVINGS_CATEGORY.icon,
  );
  if (savings.length === 1 && !taken.has(SAVINGS_CATEGORY_ID)) {
    renames.push([savings[0].id, SAVINGS_CATEGORY_ID]);
  }
  for (const [from, to] of renames) {
    if (from === to) continue;
    await tx.update(categories).set({ id: to }).where(eq(categories.id, from)).run();
    await tx
      .update(transactions)
      .set({ categoryId: to })
      .where(eq(transactions.categoryId, from))
      .run();
    await tx.update(recurring).set({ categoryId: to }).where(eq(recurring.categoryId, from)).run();
    await tx.update(budgets).set({ categoryId: to }).where(eq(budgets.categoryId, from)).run();
  }

  const accs = await tx.select().from(accounts).all();
  if (accs.length === 0 || accs.some((a) => a.id === CASH_ACCOUNT_ID)) return;
  const firstTime = Math.min(...accs.map((a) => a.createdAt.getTime()));
  const cash = accs.filter((a) => a.createdAt.getTime() === firstTime && a.icon === 'cash');
  if (cash.length !== 1) return;
  const from = cash[0].id;
  const to = CASH_ACCOUNT_ID;
  await tx.update(accounts).set({ id: to }).where(eq(accounts.id, from)).run();
  await tx
    .update(transactions)
    .set({ accountId: to })
    .where(eq(transactions.accountId, from))
    .run();
  await tx
    .update(transactions)
    .set({ toAccountId: to })
    .where(eq(transactions.toAccountId, from))
    .run();
  await tx.update(recurring).set({ accountId: to }).where(eq(recurring.accountId, from)).run();
  await tx.update(recurring).set({ toAccountId: to }).where(eq(recurring.toAccountId, from)).run();
}
