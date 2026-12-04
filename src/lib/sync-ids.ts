import { format } from 'date-fns';

/**
 * Identifiers that are the same on every device, so the same thing created
 * on two devices is one row once they sync (no duplicated "Food" category,
 * "Cash" account, budget or rent payment).
 */

/** Default category from the seed, e.g. "cat:food". */
export const defaultCategoryId = (key: string) => `cat:${key}`;

/** The "Investments" category created when spending groups are turned on. */
export const SAVINGS_CATEGORY_ID = 'cat:investments';

/** The "Cash" account created on first launch. */
export const CASH_ACCOUNT_ID = 'acc:cash';

/** Budget of a category (or the overall one) for an accounting month. */
export const budgetId = (month: string, categoryId: string | null) =>
  `budget:${month}:${categoryId ?? 'all'}`;

/** Occurrence of a recurring rule on a day (local date): one per rule per day. */
export const occurrenceId = (recurringId: string, date: Date) =>
  `${recurringId}@${format(date, 'yyyy-MM-dd')}`;
