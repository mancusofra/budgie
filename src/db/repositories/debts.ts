import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import { createId } from '@/lib/id';

import { debts, type Debt, type DebtDirection } from '../schema';
import type { AppDatabase } from '../types';

export type NewDebt = Pick<Debt, 'direction' | 'person' | 'amount' | 'date'> &
  Partial<Pick<Debt, 'note'>>;
export type DebtPatch = Partial<Pick<Debt, 'person' | 'amount' | 'note' | 'date'>>;

/** Open debts of one person, with their total still to be given back. */
export type PersonDebts = {
  person: string;
  /** Still to be given back (minor units). */
  remaining: number;
  items: Debt[];
};

/** What is still to be given back for a debt. */
export const remainingOf = (d: Pick<Debt, 'amount' | 'repaid'>) => Math.max(0, d.amount - d.repaid);

/** Groups open debts by person (case-insensitive), biggest total first. */
export function groupByPerson(open: Debt[]): PersonDebts[] {
  const byKey = new Map<string, PersonDebts>();
  for (const d of open) {
    const key = d.person.trim().toLocaleLowerCase();
    const group = byKey.get(key) ?? { person: d.person.trim(), remaining: 0, items: [] };
    group.remaining += remainingOf(d);
    group.items.push(d);
    byKey.set(key, group);
  }
  return [...byKey.values()].sort(
    (a, b) => b.remaining - a.remaining || a.person.localeCompare(b.person),
  );
}

/** Same person, whatever the case or spacing. */
export const samePerson = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Money lent and borrowed ("Crediti e debiti"). Separate from accounts:
 * nothing here ever changes a balance.
 */
export function createDebtsRepo(db: AppDatabase) {
  const d = debts;

  /** Sets repaid, closing the debt when it reaches the amount (and reopening it otherwise). */
  async function setRepaid(debt: Debt, repaid: number, now: Date) {
    const value = Math.min(Math.max(0, Math.round(repaid)), debt.amount);
    await db
      .update(d)
      .set({ repaid: value, settledAt: value >= debt.amount ? now : null })
      .where(eq(d.id, debt.id));
  }

  /** Open debts in one direction, oldest first. */
  function listOpen(direction: DebtDirection) {
    return db
      .select()
      .from(d)
      .where(and(eq(d.direction, direction), isNull(d.settledAt)))
      .orderBy(asc(d.date), asc(d.createdAt));
  }

  async function openOf(direction: DebtDirection, person: string) {
    return (await listOpen(direction)).filter((r) => samePerson(r.person, person));
  }

  return {
    /** Every debt, oldest first (live queries filter and group in memory: few rows). */
    all() {
      return db.select().from(d).orderBy(asc(d.date), asc(d.createdAt));
    },

    listOpen,

    /** Fully repaid debts in one direction, most recently closed first. */
    listSettled(direction: DebtDirection) {
      return db
        .select()
        .from(d)
        .where(and(eq(d.direction, direction), isNotNull(d.settledAt)))
        .orderBy(desc(d.settledAt));
    },

    /** Every debt of a person (open and closed), case-insensitive. */
    async listForPerson(direction: DebtDirection, person: string) {
      const rows = await db
        .select()
        .from(d)
        .where(eq(d.direction, direction))
        .orderBy(asc(d.date), asc(d.createdAt));
      return rows.filter((r) => samePerson(r.person, person));
    },

    getById(id: string) {
      return db.select().from(d).where(eq(d.id, id)).get();
    },

    async create(input: NewDebt): Promise<Debt> {
      const row: Debt = {
        id: createId(),
        direction: input.direction,
        person: input.person.trim(),
        amount: input.amount,
        repaid: 0,
        note: input.note?.trim() || null,
        date: input.date,
        settledAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await db.insert(d).values(row);
      return row;
    },

    /** Edits a debt; a new amount keeps what was already repaid (and may close or reopen it). */
    async update(id: string, patch: DebtPatch, now = new Date()): Promise<void> {
      const debt = await db.select().from(d).where(eq(d.id, id)).get();
      if (!debt) return;
      const next = {
        ...patch,
        ...(patch.person !== undefined && { person: patch.person.trim() }),
        ...(patch.note !== undefined && { note: patch.note?.trim() || null }),
      };
      await db.update(d).set(next).where(eq(d.id, id));
      if (patch.amount !== undefined && patch.amount !== debt.amount) {
        await setRepaid({ ...debt, amount: patch.amount }, debt.repaid, now);
      }
    },

    /** Records a partial repayment (minor units) of one debt. */
    async repay(id: string, amount: number, now = new Date()): Promise<void> {
      const debt = await db.select().from(d).where(eq(d.id, id)).get();
      if (debt) await setRepaid(debt, debt.repaid + amount, now);
    },

    /**
     * Records a repayment for a person: it pays off their oldest open debts
     * first. Returns what couldn't be applied (more than they owed).
     */
    async repayPerson(
      direction: DebtDirection,
      person: string,
      amount: number,
      now = new Date(),
    ): Promise<number> {
      let left = Math.round(amount);
      const open = await openOf(direction, person);
      for (const debt of open) {
        if (left <= 0) break;
        const part = Math.min(left, remainingOf(debt));
        await setRepaid(debt, debt.repaid + part, now);
        left -= part;
      }
      return left;
    },

    /** Marks everything a person owes (or is owed) as given back. */
    async settlePerson(direction: DebtDirection, person: string, now = new Date()) {
      const open = await openOf(direction, person);
      for (const debt of open) await setRepaid(debt, debt.amount, now);
    },

    /** Reopens a closed debt (nothing repaid). */
    async reopen(id: string): Promise<void> {
      await db.update(d).set({ repaid: 0, settledAt: null }).where(eq(d.id, id));
    },

    async remove(id: string): Promise<void> {
      await db.delete(d).where(eq(d.id, id));
    },
  };
}
