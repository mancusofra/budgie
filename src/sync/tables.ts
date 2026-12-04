/**
 * What is synced between devices: tables, their primary key and columns
 * (SQLite names). The outbox triggers (migration 0008_sync_outbox) are
 * generated from the same lists; a test checks they match the real tables.
 *
 * Order matters when applying: parents before the rows that reference them.
 */
export const SYNCED_TABLES = {
  accounts: {
    pk: 'id',
    columns: [
      'id',
      'name',
      'currency',
      'initial_balance',
      'icon',
      'color',
      'sort_order',
      'archived',
      'created_at',
      'updated_at',
    ],
  },
  categories: {
    pk: 'id',
    columns: [
      'id',
      'name',
      'type',
      'spending_group',
      'icon',
      'color',
      'sort_order',
      'archived',
      'created_at',
      'updated_at',
    ],
  },
  recurring: {
    pk: 'id',
    columns: [
      'id',
      'type',
      'amount',
      'account_id',
      'category_id',
      'to_account_id',
      'to_amount',
      'note',
      'frequency',
      'interval',
      'start_date',
      'end_date',
      'count',
      'paused',
      'created_at',
      'updated_at',
    ],
  },
  transactions: {
    pk: 'id',
    columns: [
      'id',
      'type',
      'amount',
      'account_id',
      'to_account_id',
      'to_amount',
      'category_id',
      'date',
      'note',
      'recurring_id',
      'created_at',
      'updated_at',
    ],
  },
  budget_months: { pk: 'month', columns: ['month', 'created_at', 'updated_at'] },
  budgets: {
    pk: 'id',
    columns: ['id', 'category_id', 'amount', 'period', 'month', 'created_at', 'updated_at'],
  },
  debts: {
    pk: 'id',
    columns: [
      'id',
      'direction',
      'person',
      'amount',
      'repaid',
      'note',
      'date',
      'settled_at',
      'created_at',
      'updated_at',
    ],
  },
  settings: { pk: 'key', columns: ['key', 'value', 'updated_at'] },
} as const;

export type SyncedTable = keyof typeof SYNCED_TABLES;

export const isSyncedTable = (name: string): name is SyncedTable => name in SYNCED_TABLES;

/**
 * Settings shared by every device. The others (theme, language, biometric
 * lock, Home ring, Stats layout, onboarding, seed version) stay per device.
 */
export const SHARED_SETTINGS = [
  'currency',
  'weekStart',
  'monthStartDay',
  'groupsEnabled',
  'groupShares',
  'referenceIncome',
] as const;

/** Bookkeeping column: carried with the row, never a conflict on its own. */
export const UPDATED_AT = 'updated_at';
