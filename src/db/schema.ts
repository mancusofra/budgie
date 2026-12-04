import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Last change of a row, for sync. Kept up to date by SQLite triggers
 * (migration 0006): writes don't need to set it.
 */
const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`0`);

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  currency: text('currency').notNull(),
  initialBalance: integer('initial_balance').notNull().default(0),
  icon: text('icon'),
  color: text('color'),
  sortOrder: integer('sort_order').notNull().default(0),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: updatedAt(),
});

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type', { enum: ['expense', 'income'] }).notNull(),
  /**
   * Spending group (needs / wants / savings) for expense categories;
   * NULL for income categories.
   */
  spendingGroup: text('spending_group', { enum: ['need', 'want', 'save'] }),
  icon: text('icon').notNull(),
  color: text('color').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: updatedAt(),
});

/**
 * A transaction that repeats (rent, subscriptions, salary). Occurrence n
 * falls on startDate + n × interval × frequency: always computed from the start,
 * so "monthly from the 31st" goes back to the 31st after February.
 */
export const recurring = sqliteTable('recurring', {
  id: text('id').primaryKey(),
  type: text('type', { enum: ['expense', 'income', 'transfer'] }).notNull(),
  amount: integer('amount').notNull(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.id),
  categoryId: text('category_id').references(() => categories.id),
  toAccountId: text('to_account_id').references(() => accounts.id),
  toAmount: integer('to_amount'),
  note: text('note'),
  frequency: text('frequency', { enum: ['day', 'week', 'month', 'year'] }).notNull(),
  interval: integer('interval').notNull().default(1),
  startDate: integer('start_date', { mode: 'timestamp_ms' }).notNull(),
  /** Last valid day (inclusive); NULL = no end. */
  endDate: integer('end_date', { mode: 'timestamp_ms' }),
  /** Occurrences already logged as transactions. */
  count: integer('count').notNull().default(0),
  paused: integer('paused', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    type: text('type', { enum: ['expense', 'income', 'transfer'] }).notNull(),
    /** Amount in minor units (cents), always positive. */
    amount: integer('amount').notNull(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    toAccountId: text('to_account_id').references(() => accounts.id),
    /** Amount received by the destination account, if in a different currency. */
    toAmount: integer('to_amount'),
    categoryId: text('category_id').references(() => categories.id),
    date: integer('date', { mode: 'timestamp_ms' }).notNull(),
    note: text('note'),
    /** Recurring rule that generated it (kept, as NULL, if the rule is deleted). */
    recurringId: text('recurring_id').references(() => recurring.id, { onDelete: 'set null' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('tx_date_idx').on(t.date),
    index('tx_category_date_idx').on(t.categoryId, t.date),
    index('tx_account_date_idx').on(t.accountId, t.date),
  ],
);

export const budgets = sqliteTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    /** NULL = overall budget. */
    categoryId: text('category_id').references(() => categories.id),
    amount: integer('amount').notNull(),
    period: text('period', { enum: ['week', 'month', 'year'] }).notNull(),
    /** Month it belongs to ('YYYY-MM', start of the accounting month). */
    month: text('month').notNull().default(''),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [index('budgets_month_idx').on(t.month)],
);

/**
 * Months in which the set of budgets was defined or changed. A month
 * without a row inherits the budgets of the latest earlier month that has one
 * (even an empty one: "delete everything" also applies to later months).
 */
export const budgetMonths = sqliteTable('budget_months', {
  month: text('month').primaryKey(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: updatedAt(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  /** Value serialized as JSON. */
  value: text('value').notNull(),
  updatedAt: updatedAt(),
});

/**
 * Money lent to or borrowed from people ("Crediti e debiti"). A reminder only:
 * never part of balances, statistics, spending groups or the PDF report, and
 * repayments never create transactions. Amounts in the main currency.
 */
export const debts = sqliteTable(
  'debts',
  {
    id: text('id').primaryKey(),
    /** 'owed' = someone owes me, 'owe' = I owe someone. */
    direction: text('direction', { enum: ['owed', 'owe'] }).notNull(),
    person: text('person').notNull(),
    /** Amount in minor units (cents), always positive. */
    amount: integer('amount').notNull(),
    /** Part already given back (minor units, 0 to amount). */
    repaid: integer('repaid').notNull().default(0),
    note: text('note'),
    date: integer('date', { mode: 'timestamp_ms' }).notNull(),
    /** When it was fully repaid; NULL while still open. */
    settledAt: integer('settled_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [index('debts_direction_idx').on(t.direction, t.settledAt)],
);

/**
 * Rows deleted on this device, for sync: other devices must delete them too,
 * and a deleted row never comes back. Written by SQLite triggers (migration
 * 0006) on every delete; re-inserting the same id removes its tombstone.
 */
export const syncTombstones = sqliteTable(
  'sync_tombstones',
  {
    tableName: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tableName, t.rowId] })],
);

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type Recurring = typeof recurring.$inferSelect;
export type Frequency = Recurring['frequency'];
export type CategoryType = Category['type'];
export type SpendingGroup = NonNullable<Category['spendingGroup']>;
export type TransactionType = Transaction['type'];
export type Debt = typeof debts.$inferSelect;
export type DebtDirection = Debt['direction'];

// --- Sync engine (per device, never synced themselves) ---------------------

/** Device state for sync: device id, logical clock, recording/applying flags. */
export const syncState = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/**
 * Local writes not yet turned into changes, in order. Filled by triggers
 * (migration 0008) while sync is on; drained by the engine.
 */
export const syncOutbox = sqliteTable('sync_outbox', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  tableName: text('table_name').notNull(),
  rowId: text('row_id').notNull(),
  op: text('op', { enum: ['upsert', 'delete'] }).notNull(),
  /** JSON array of changed columns (nulls for unchanged ones); NULL = all. */
  fields: text('fields'),
  /** JSON object with the whole row after the write; NULL for a delete. */
  data: text('data'),
  /** When the write happened (ms). */
  changedAt: integer('changed_at').notNull(),
});

/** Changes made here, with their logical time, waiting to be sent. */
export const syncPending = sqliteTable('sync_pending', {
  hlc: text('hlc').primaryKey(),
  tableName: text('table_name').notNull(),
  rowId: text('row_id').notNull(),
  op: text('op', { enum: ['upsert', 'delete'] }).notNull(),
  /** JSON array of changed columns. */
  fields: text('fields').notNull(),
  data: text('data'),
});

/** Logical time of the last change of every field of every synced row. */
export const syncClocks = sqliteTable(
  'sync_clocks',
  {
    tableName: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    field: text('field').notNull(),
    hlc: text('hlc').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tableName, t.rowId, t.field] })],
);
