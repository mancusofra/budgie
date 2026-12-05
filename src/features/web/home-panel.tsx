import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { DebtsChip } from '@/features/debts/debts-chip';
import { useAccounts, useAccountScope } from '@/features/accounts/hooks';
import { useCurrency } from '@/features/settings/hooks';
import { BudgetRow } from '@/features/stats/budget-row';
import { useBudgetProgress } from '@/features/stats/hooks';
import { DetailedTransactionRow } from '@/features/transactions/detailed-row';
import {
  usePeriodTotals,
  useSelectedPeriod,
  useTransactionList,
} from '@/features/transactions/hooks';
import { useTheme } from '@/hooks/use-theme';
import { dateLocale, deviceLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { Radius, Spacing, TabularNums } from '@/theme';

const RECENT = 5;

/**
 * Wide web Home, beside the donut: totals, the latest transactions of the
 * period, this month's budgets (if any) and open debts.
 */
export function HomeSidePanel() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const mainCurrency = useCurrency();
  const accounts = useAccounts();
  const { period, range } = useSelectedPeriod();
  const { scope, currency, mainScope } = useAccountScope();
  const totals = usePeriodTotals(range, scope);
  const recent = useTransactionList({ ...range, ...scope, limit: RECENT });
  const { month, monthKey, progress } = useBudgetProgress(period, range, mainScope);
  const money = (minor: number) => formatMoney(minor, currency, deviceLocale);
  const monthLabel = month.from
    ? format(month.from, 'LLLL yyyy', { locale: dateLocale(i18n.language) })
    : '';

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.tiles}>
        <Surface style={styles.tile}>
          <Text variant="overline" color="textSecondary">
            {t('home.expenses')}
          </Text>
          <Text style={[styles.tileValue, { color: theme.expense }]} numberOfLines={1}>
            {money(totals.expense)}
          </Text>
        </Surface>
        <Surface style={styles.tile}>
          <Text variant="overline" color="textSecondary">
            {t('home.income')}
          </Text>
          <Text style={[styles.tileValue, { color: theme.income }]} numberOfLines={1}>
            {money(totals.income)}
          </Text>
        </Surface>
      </View>

      {/* Not a card: rows have the page background (it hides the swipe-to-delete layer) */}
      <View style={styles.recent}>
        <View style={styles.cardHeader}>
          <Text variant="overline" color="textSecondary">
            {t('web.recent')}
          </Text>
          <Pressable
            onPress={() => router.navigate('/transactions')}
            accessibilityRole="link"
            hitSlop={8}
            style={styles.link}>
            <Text variant="caption" style={{ color: theme.primary, fontWeight: '600' }}>
              {t('web.seeAll')}
            </Text>
            <MaterialCommunityIcons name="chevron-right" size={16} color={theme.primary} />
          </Pressable>
        </View>
        {recent.length === 0 ? (
          <Text color="textSecondary">{t('transactions.empty')}</Text>
        ) : (
          <View style={styles.rows}>
            {recent.map((item) => (
              <DetailedTransactionRow
                key={item.transaction.id}
                item={item}
                money={money}
                showAccount={accounts.length > 1}
              />
            ))}
          </View>
        )}
      </View>

      {progress.length > 0 && (
        <Surface style={styles.card}>
          <Text variant="overline" color="textSecondary">
            {t('stats.budgets', { month: monthLabel })}
          </Text>
          {progress.map((b) => (
            <BudgetRow
              key={b.id}
              budget={b}
              monthKey={monthKey}
              money={(minor) => formatMoney(minor, mainCurrency, deviceLocale)}
            />
          ))}
        </Surface>
      )}

      <DebtsChip />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.three, paddingBottom: Spacing.three },
  tiles: { flexDirection: 'row', gap: Spacing.three },
  tile: { flex: 1, borderRadius: Radius + 4, padding: Spacing.three, gap: Spacing.one },
  tileValue: { fontSize: 20, lineHeight: 26, fontWeight: '700', ...TabularNums },
  card: { borderRadius: Radius + 4, padding: Spacing.three, gap: Spacing.three },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { flexDirection: 'row', alignItems: 'center' },
  recent: { gap: Spacing.one },
  rows: { marginHorizontal: -Spacing.three },
});
