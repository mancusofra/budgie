import { useMemo } from 'react';

import { repos } from '@/db/client';
import { useLiveQuery } from '@/db/live-query';
import { groupByPerson, remainingOf, samePerson, type PersonDebts } from '@/db/repositories';
import type { Debt, DebtDirection } from '@/db/schema';

/** Every debt, live. undefined while loading. */
function useAllDebts(): Debt[] | undefined {
  const { data, updatedAt } = useLiveQuery(repos.debts.all());
  return updatedAt ? data : undefined;
}

export type DebtTotals = { owed: number; owe: number };

/** What is still open in each direction (minor units). */
export function totalsOf(all: Debt[]): DebtTotals {
  const totals: DebtTotals = { owed: 0, owe: 0 };
  for (const d of all) if (!d.settledAt) totals[d.direction] += remainingOf(d);
  return totals;
}

export function useDebtTotals(): DebtTotals {
  const all = useAllDebts();
  return useMemo(() => totalsOf(all ?? []), [all]);
}

/** One direction: open debts grouped by person, closed ones, total; loaded = false while loading. */
export function useDebts(direction: DebtDirection) {
  const all = useAllDebts();
  return useMemo(() => {
    const rows = (all ?? []).filter((d) => d.direction === direction);
    const open = rows.filter((d) => !d.settledAt);
    const settled = rows
      .filter((d) => d.settledAt)
      .sort((a, b) => +(b.settledAt ?? 0) - +(a.settledAt ?? 0));
    const people: PersonDebts[] = groupByPerson(open);
    const total = people.reduce((sum, p) => sum + p.remaining, 0);
    return { loaded: !!all, people, settled, total };
  }, [all, direction]);
}

/** Every debt of one person in one direction: open first (oldest first), then closed. */
export function usePersonDebts(direction: DebtDirection, person: string) {
  const all = useAllDebts();
  return useMemo(() => {
    const rows = (all ?? []).filter(
      (d) => d.direction === direction && samePerson(d.person, person),
    );
    const open = rows.filter((d) => !d.settledAt);
    const settled = rows.filter((d) => d.settledAt);
    const remaining = open.reduce((sum, d) => sum + remainingOf(d), 0);
    return { loaded: !!all, open, settled, remaining };
  }, [all, direction, person]);
}

/** One debt: undefined while loading, null if not found. */
export function useDebt(id: string | undefined): Debt | null | undefined {
  const all = useAllDebts();
  if (!all) return undefined;
  return all.find((d) => d.id === id) ?? null;
}

/** Names already used, most recent first (for suggestions). */
export function usePeople(): string[] {
  const all = useAllDebts();
  return useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const d of [...(all ?? [])].sort((a, b) => +b.createdAt - +a.createdAt)) {
      const key = d.person.trim().toLocaleLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        names.push(d.person.trim());
      }
    }
    return names;
  }, [all]);
}
