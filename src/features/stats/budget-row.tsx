import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/transactions/category-icon';
import { Text } from '@/components/ui/text';
import { useCategories } from '@/features/categories/hooks';
import { useTheme } from '@/hooks/use-theme';
import { Spacing, TabularNums } from '@/theme';

import type { BudgetProgress } from './hooks';

/** One budget of the month: spent / limit, a bar and how it's going (tap = edit). */
export function BudgetRow({
  budget,
  money,
  monthKey,
}: {
  budget: BudgetProgress;
  money: (m: number) => string;
  monthKey: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const categories = useCategories('expense', { includeArchived: true });
  const category = budget.categoryId
    ? categories.find((c) => c.id === budget.categoryId)
    : undefined;

  const statusColor =
    budget.level === 'over'
      ? theme.expense
      : budget.level === 'warning'
        ? theme.warning
        : theme.income;
  const status =
    budget.level === 'over'
      ? {
          icon: 'alert-octagon' as const,
          text: t('stats.statusOver', { amount: money(-budget.remaining) }),
        }
      : budget.level === 'warning'
        ? {
            icon: 'alert' as const,
            text: t('stats.statusWarning', { percent: Math.round(budget.ratio * 100) }),
          }
        : {
            icon: 'check-circle-outline' as const,
            text: t('stats.statusOk', { amount: money(budget.remaining) }),
          };

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: '/budget/[id]', params: { id: budget.id, month: monthKey } })
      }
      style={({ pressed }) => [styles.budgetRow, pressed && { opacity: 0.6 }]}>
      <View style={styles.rankTop}>
        {category ? (
          <CategoryIcon icon={category.icon} color={category.color} size={28} />
        ) : (
          <CategoryIcon icon="wallet-outline" color={theme.textSecondary} size={28} />
        )}
        <Text numberOfLines={1} style={[styles.flex, styles.rankName]}>
          {category?.name ?? t('stats.globalBudget')}
        </Text>
        <Text variant="caption" color="textSecondary" style={TabularNums}>
          {t('stats.spentOf', { spent: money(budget.spent), amount: money(budget.amount) })}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.min(Math.max(budget.ratio * 100, 1), 100)}%`,
              backgroundColor: statusColor,
            },
          ]}
        />
      </View>
      <View style={styles.change}>
        <MaterialCommunityIcons name={status.icon} size={14} color={statusColor} />
        <Text variant="caption" color="textSecondary">
          {status.text}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rankTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  rankName: { fontWeight: '500' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  fill: { height: 6, borderRadius: 3 },
  budgetRow: { gap: 2 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flex: { flex: 1 },
});
