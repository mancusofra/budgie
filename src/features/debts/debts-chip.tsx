import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/ui/text';
import { useCurrency } from '@/features/settings/hooks';
import { useTheme } from '@/hooks/use-theme';
import { deviceLocale } from '@/i18n';
import { withAlpha } from '@/lib/color';
import { formatMoney } from '@/lib/money';
import { Radius, Spacing } from '@/theme';

import { useDebtTotals } from './hooks';

/** "Owed to you · You owe" summary line: only the parts that are open. */
export function debtsSummary(
  t: (key: string, options?: Record<string, unknown>) => string,
  totals: { owed: number; owe: number },
  currency: string,
): string | undefined {
  const parts = [];
  if (totals.owed > 0)
    parts.push(t('debts.homeOwed', { amount: formatMoney(totals.owed, currency, deviceLocale) }));
  if (totals.owe > 0)
    parts.push(t('debts.homeOwe', { amount: formatMoney(totals.owe, currency, deviceLocale) }));
  return parts.length ? parts.join(' · ') : undefined;
}

/**
 * Home: one thin line with what is still open, only when something is.
 * Ignores the account filter and the period: debts aren't part of either.
 */
export function DebtsChip() {
  const { t } = useTranslation();
  const theme = useTheme();
  const currency = useCurrency();
  const totals = useDebtTotals();
  const text = debtsSummary(t, totals, currency);
  if (!text) return null;

  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/debts', params: { tab: totals.owed > 0 ? 'owed' : 'owe' } })
      }
      accessibilityRole="button"
      accessibilityLabel={`${t('debts.title')}: ${text}`}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: withAlpha(theme.primary, 0.12), opacity: pressed ? 0.6 : 1 },
      ]}>
      <MaterialCommunityIcons name="hand-coin-outline" size={18} color={theme.primary} />
      <Text numberOfLines={1} style={[styles.text, { color: theme.primary }]}>
        {text}
      </Text>
      <MaterialCommunityIcons name="chevron-right" size={18} color={theme.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius,
    marginBottom: Spacing.two,
  },
  text: { flex: 1, fontWeight: '600', fontSize: 14 },
});
