import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';
import { router, useIsFocused } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/transactions/category-icon';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { useAccounts } from '@/features/accounts/hooks';
import { useCategories } from '@/features/categories/hooks';
import { useCurrency } from '@/features/settings/hooks';
import { useTheme } from '@/hooks/use-theme';
import { dateLocale, deviceLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { isTyping } from '@/features/web/keyboard';
import { useUIStore } from '@/store/ui';
import { Radius, Spacing, TabularNums } from '@/theme';

import { useDeleteTransaction, useTransaction } from './hooks';

/**
 * Wide web Transactions: the selected transaction beside the list. Edit opens
 * the usual window; Delete (button or key) removes it, with the usual undo.
 */
export function TransactionDetail({ id, onClose }: { id?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();

  if (!id) {
    return (
      <Surface style={[styles.panel, styles.empty]}>
        <MaterialCommunityIcons
          name="cursor-default-click-outline"
          size={36}
          color={theme.textSecondary}
        />
        <Text color="textSecondary" style={styles.center}>
          {t('web.selectTransaction')}
        </Text>
      </Surface>
    );
  }
  return <Detail id={id} onClose={onClose} />;
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const mainCurrency = useCurrency();
  const tx = useTransaction(id);
  const accounts = useAccounts();
  const categories = useCategories(undefined, { includeArchived: true });
  const groupsEnabled = useUIStore((s) => s.groupsEnabled);
  const deleteTransaction = useDeleteTransaction();
  // Not focused = a window is open over the screen: the keys are its own
  const focused = useIsFocused();

  // Deleted (here or elsewhere): nothing to show any more
  useEffect(() => {
    if (tx === null) onClose();
  }, [tx, onClose]);

  const remove = () => {
    if (!tx) return;
    onClose();
    deleteTransaction(tx);
  };
  const edit = () => router.push({ pathname: '/transaction/[id]', params: { id } });

  // Enter = edit, Delete = delete (not while typing in a field or with a window open)
  useEffect(() => {
    if (typeof document === 'undefined' || !focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      // Enter on a focused button presses that button
      const onButton = (e.target as Element | null)?.closest?.('[role="button"],[role="link"]');
      if (e.key === 'Enter' && !onButton) edit();
      else if (e.key === 'Delete') remove();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (!tx) return <Surface style={styles.panel} />;

  const account = accounts.find((a) => a.id === tx.accountId);
  const toAccount = accounts.find((a) => a.id === tx.toAccountId);
  const category = categories.find((c) => c.id === tx.categoryId);
  const color =
    tx.type === 'expense' ? theme.expense : tx.type === 'income' ? theme.income : theme.text;
  const title =
    tx.type === 'transfer'
      ? t('transactions.transfer')
      : t(tx.type === 'expense' ? 'transaction.newExpense' : 'transaction.newIncome');
  const date = format(tx.date, 'EEEE d MMMM yyyy', { locale: dateLocale(i18n.language) });

  return (
    <Surface style={styles.panel}>
      <View style={styles.header}>
        <Text variant="subtitle" style={styles.flex}>
          {title}
        </Text>
        <IconButton icon="pencil-outline" label={t('transaction.edit')} onPress={edit} />
        <IconButton
          icon="delete-outline"
          label={t('common.delete')}
          color={theme.expense}
          onPress={remove}
        />
        <IconButton icon="close" label={t('transaction.close')} onPress={onClose} />
      </View>
      <Text style={[styles.amount, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {formatMoney(tx.amount, account?.currency ?? mainCurrency, deviceLocale)}
      </Text>
      <ScrollView contentContainerStyle={styles.fields}>
        {category && (
          <Field label={t('web.category')}>
            <View style={styles.inline}>
              <CategoryIcon icon={category.icon} color={category.color} size={24} filled />
              <Text>{category.name}</Text>
            </View>
          </Field>
        )}
        <Field label={t(tx.type === 'transfer' ? 'web.fromTo' : 'web.account')}>
          <Text>
            {tx.type === 'transfer'
              ? `${account?.name ?? '—'} → ${toAccount?.name ?? '—'}`
              : (account?.name ?? '—')}
          </Text>
        </Field>
        <Field label={t('web.date')}>
          <Text>{date.charAt(0).toUpperCase() + date.slice(1)}</Text>
        </Field>
        {!!tx.note && (
          <Field label={t('web.note')}>
            <Text>{tx.note}</Text>
          </Field>
        )}
        {groupsEnabled && category?.spendingGroup && (
          <Field label={t('groups.group')}>
            <Text>{t(`groups.${category.spendingGroup}`)}</Text>
          </Field>
        )}
        {tx.recurringId && (
          <Pressable
            accessibilityRole="link"
            onPress={() =>
              router.push({ pathname: '/recurring/[id]', params: { id: tx.recurringId! } })
            }
            style={styles.inline}>
            <MaterialCommunityIcons name="repeat" size={16} color={theme.textSecondary} />
            <Text variant="caption" color="textSecondary">
              {t('recurring.partOf')}
            </Text>
            <Text variant="caption" style={{ color: theme.primary, fontWeight: '600' }}>
              {t('recurring.manage')}
            </Text>
          </Pressable>
        )}
      </ScrollView>
      <Text variant="caption" color="textSecondary">
        {t('web.detailHint')}
      </Text>
    </Surface>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.field, { borderColor: theme.border }]}>
      <Text color="textSecondary" style={styles.fieldLabel}>
        {label}
      </Text>
      <View style={styles.flex}>{children}</View>
    </View>
  );
}

function IconButton({
  icon,
  label,
  color,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  color?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}>
      <View style={[styles.iconButton, { backgroundColor: theme.backgroundElement }]}>
        <MaterialCommunityIcons name={icon} size={20} color={color ?? theme.text} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, borderRadius: Radius + 4, padding: Spacing.three, gap: Spacing.three },
  empty: { alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  center: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  amount: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '700',
    textAlign: 'right',
    ...TabularNums,
  },
  fields: { gap: 0 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fieldLabel: { width: 96 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
});
