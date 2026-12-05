import { useTranslation } from 'react-i18next';

import { TransactionRow } from '@/components/transactions/transaction-row';
import { useTheme } from '@/hooks/use-theme';

import { useDeleteTransaction, useTransactionList } from './hooks';
import { useOpenTransaction } from './open-transaction';

export type DetailedRow = ReturnType<typeof useTransactionList>[number];

/** Signed amount: expenses negative, income positive, transfers 0. */
export const signedAmount = ({ transaction: tx }: DetailedRow) =>
  tx.type === 'expense' ? -tx.amount : tx.type === 'income' ? tx.amount : 0;

/**
 * A transaction of any type (search results, recent ones): category or
 * "Transfer", note and account, signed amount. Tap = open (or select).
 */
export function DetailedTransactionRow({
  item,
  money,
  showAccount,
}: {
  item: DetailedRow;
  money: (minor: number) => string;
  /** With more than one account: the account name in the subtitle. */
  showAccount: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const deleteTransaction = useDeleteTransaction();
  const { open, selectedId } = useOpenTransaction();
  const tx = item.transaction;
  const isTransfer = tx.type === 'transfer';
  const signed = signedAmount(item);
  const signedMoney =
    signed > 0 ? `+${money(signed)}` : signed < 0 ? `−${money(-signed)}` : money(0);
  const accountText = isTransfer
    ? `${item.account.name} → ${item.toAccount?.name ?? '—'}`
    : showAccount
      ? item.account.name
      : undefined;

  return (
    <TransactionRow
      title={isTransfer ? t('transactions.transfer') : (item.category?.name ?? '—')}
      subtitle={[tx.note, accountText].filter(Boolean).join(' · ')}
      amount={isTransfer ? money(tx.amount) : signedMoney}
      kind={tx.type}
      icon={isTransfer ? 'swap-horizontal' : (item.category?.icon ?? 'help')}
      color={isTransfer ? theme.textSecondary : (item.category?.color ?? theme.textSecondary)}
      group={isTransfer ? null : item.category?.spendingGroup}
      deleteLabel={t('common.delete')}
      onPress={() => open(tx.id)}
      onDelete={() => deleteTransaction(tx)}
      recurringLabel={tx.recurringId ? t('recurring.partOf') : undefined}
      selected={selectedId === tx.id}
    />
  );
}
