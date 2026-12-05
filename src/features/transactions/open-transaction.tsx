import { router } from 'expo-router';
import { createContext, useContext } from 'react';

type Selection = {
  /** Transaction shown in the side panel (wide web Transactions screen). */
  selectedId?: string;
  /** Present when rows should select instead of opening the edit window. */
  select?: (id: string) => void;
};

const SelectionContext = createContext<Selection>({});

/** Rows inside it select their transaction (shown beside the list) instead of opening it. */
export const TransactionSelectionProvider = SelectionContext.Provider;

/** What a tap on a transaction row does: edit window, or select it for the side panel. */
export function useOpenTransaction() {
  const { selectedId, select } = useContext(SelectionContext);
  return {
    selectedId,
    open: (id: string) =>
      select ? select(id) : router.push({ pathname: '/transaction/[id]', params: { id } }),
  };
}
