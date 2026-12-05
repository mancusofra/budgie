import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format, isToday, isYesterday } from 'date-fns';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, SectionList, StyleSheet, TextInput, View } from 'react-native';

import { PeriodHeader } from '@/components/transactions/period-header';
import { TransactionRow } from '@/components/transactions/transaction-row';
import { Screen, useTabBarSpace } from '@/components/ui/screen';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import type { Category } from '@/db/schema';
import { useAccounts, useAccountScope } from '@/features/accounts/hooks';
import { useCategories } from '@/features/categories/hooks';
import { CategoryGroup } from '@/features/transactions/category-group';
import { TransactionDetail } from '@/features/transactions/transaction-detail';
import { Kbd } from '@/features/web/kbd';
import { useWebLayout } from '@/features/web/web-frames';
import { DetailedTransactionRow, signedAmount } from '@/features/transactions/detailed-row';
import {
  TransactionSelectionProvider,
  useOpenTransaction,
} from '@/features/transactions/open-transaction';
import {
  useCategoryStats,
  useDeleteTransaction,
  usePeriodTotals,
  useSelectedPeriod,
  useTransactionList,
} from '@/features/transactions/hooks';
import { useTheme } from '@/hooks/use-theme';
import { dateLocale, deviceLocale } from '@/i18n';
import type { AccountScope } from '@/lib/account-scope';
import { groupByDay } from '@/lib/group';
import { formatMoney } from '@/lib/money';
import type { PeriodRange } from '@/lib/period';
import { useUIStore } from '@/store/ui';
import { Radius, Spacing, TabularNums } from '@/theme';

type TypeFilter = 'all' | 'expense' | 'income' | 'transfer';
const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'web.filterAll' },
  { value: 'expense', label: 'home.expenses' },
  { value: 'income', label: 'home.income' },
  { value: 'transfer', label: 'transfer.section' },
];

export default function TransactionsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { range } = useSelectedPeriod();
  const { scope, currency } = useAccountScope();
  const openCategory = useUIStore((s) => s.openCategory);
  const totals = usePeriodTotals(range, scope);
  const stats = useCategoryStats(range, scope);
  // Archived ones too: their transactions are still in the period
  const categories = useCategories(undefined, { includeArchived: true });

  const tabBarSpace = useTabBarSpace();
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  // Wide web: search always visible, type filter, details beside the list
  const { twoColumns } = useWebLayout();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [selectedId, setSelectedId] = useState<string>();
  const shows = (type: Exclude<TypeFilter, 'all'>) =>
    !twoColumns || typeFilter === 'all' || typeFilter === type;
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  const accounts = useAccounts();
  const accountFilter = useUIStore((s) => s.accountFilter);
  const accountName = accounts.find((a) => a.id === accountFilter)?.name ?? t('accounts.all');

  // "/" shortcut: open the search (once per request) and put the cursor in it
  const searchRequest = useUIStore((s) => s.searchRequest);
  const [handledSearch, setHandledSearch] = useState(0);
  if (searchRequest !== handledSearch) {
    setHandledSearch(searchRequest);
    setSearchOpen(true);
  }
  useEffect(() => {
    if (searchRequest) searchInput.current?.focus();
  }, [searchRequest]);

  // Coming from a tap on a slice: open only that category (once per request)
  const [handledOpenAt, setHandledOpenAt] = useState(0);
  if (openCategory && openCategory.at !== handledOpenAt) {
    setHandledOpenAt(openCategory.at);
    setExpanded(new Set([openCategory.id]));
    setSearchOpen(false);
    setSearch('');
  }

  const money = (minor: number) => formatMoney(minor, currency, deviceLocale);
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const groups = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const rows = stats.flatMap((s) => {
      const category = s.categoryId ? byId.get(s.categoryId) : undefined;
      return category ? [{ ...s, category }] : [];
    });
    return {
      expense: rows.filter((r) => r.type === 'expense'),
      income: rows.filter((r) => r.type === 'income'),
    };
  }, [stats, categories]);

  const balance = totals.balance;
  const balanceColor =
    balance < 0 ? theme.expense : balance > 0 ? theme.income : theme.textSecondary;
  const searching = (searchOpen || twoColumns) && search.trim().length > 0;
  const hasTransfers =
    useTransactionList({
      ...range,
      type: 'transfer',
      ...scope,
      limit: 1,
    }).length > 0;

  const section = (
    title: string,
    total: number,
    rows: { category: Category; total: number; count: number }[],
  ) =>
    rows.length > 0 && (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text variant="overline" color="textSecondary">
            {title}
          </Text>
          <Text variant="caption" color="textSecondary" style={styles.tabular}>
            {money(total)}
          </Text>
        </View>
        {rows.map((r) => (
          <CategoryGroup
            key={r.category.id}
            category={r.category}
            total={r.total}
            count={r.count}
            expanded={expanded.has(r.category.id)}
            onToggle={() => toggle(r.category.id)}
            range={range}
            scope={scope}
            money={money}
          />
        ))}
      </View>
    );

  const searchField = (
    <Surface style={[styles.search, twoColumns && styles.flex]}>
      <MaterialCommunityIcons name="magnify" size={20} color={theme.textSecondary} />
      <TextInput
        ref={searchInput}
        autoFocus={!twoColumns}
        value={search}
        onChangeText={setSearch}
        placeholder={t('transactions.search')}
        placeholderTextColor={theme.textSecondary}
        style={[styles.searchInput, { color: theme.text }]}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {twoColumns && !search && <Kbd>/</Kbd>}
      {twoColumns && !!search && (
        <Pressable
          onPress={() => setSearch('')}
          accessibilityRole="button"
          accessibilityLabel={t('web.clearSearch')}
          hitSlop={8}>
          <MaterialCommunityIcons name="close" size={18} color={theme.textSecondary} />
        </Pressable>
      )}
    </Surface>
  );

  const balancePill = (
    <Surface tint={balanceColor} style={twoColumns ? styles.balanceInline : styles.balance}>
      <Text style={[styles.balanceLabel, { color: balanceColor }]}>{t('home.balance')}</Text>
      <Text style={[styles.balanceAmount, { color: balanceColor }]}>{money(balance)}</Text>
    </Surface>
  );

  const header = twoColumns ? (
    <View style={styles.header}>
      <PeriodHeader inline />
      <View style={styles.balanceRow}>
        {searchField}
        {balancePill}
      </View>
      <View style={styles.chips}>
        {TYPE_FILTERS.map((f) => {
          const on = typeFilter === f.value;
          return (
            <Pressable
              key={f.value}
              onPress={() => setTypeFilter(f.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                { backgroundColor: on ? theme.backgroundSelected : theme.surface },
              ]}>
              <Text
                variant="caption"
                style={[styles.chipLabel, { color: on ? theme.text : theme.textSecondary }]}>
                {t(f.label)}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => router.push('/account/select')}
          accessibilityRole="button"
          accessibilityLabel={`${t('accounts.select')}: ${accountName}`}
          style={[styles.chip, styles.chipRow, { backgroundColor: theme.surface }]}>
          <MaterialCommunityIcons name="wallet-outline" size={14} color={theme.textSecondary} />
          <Text variant="caption" style={styles.chipLabel}>
            {accountName}
          </Text>
          <MaterialCommunityIcons name="chevron-down" size={14} color={theme.textSecondary} />
        </Pressable>
      </View>
    </View>
  ) : (
    <View style={styles.header}>
      <PeriodHeader />
      <View style={styles.balanceRow}>
        {balancePill}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('transactions.search')}
          accessibilityState={{ expanded: searchOpen }}
          onPress={() => {
            setSearchOpen((o) => !o);
            setSearch('');
          }}>
          <Surface interactive tint={searchOpen ? theme.primary : undefined} style={styles.round}>
            <MaterialCommunityIcons
              name={searchOpen ? 'close' : 'magnify'}
              size={22}
              color={searchOpen ? theme.primary : theme.text}
            />
          </Surface>
        </Pressable>
      </View>
      {searchOpen && searchField}
    </View>
  );

  const list = searching ? (
    <SearchResults
      search={search.trim()}
      range={range}
      scope={scope}
      money={money}
      type={twoColumns && typeFilter !== 'all' ? typeFilter : undefined}
    />
  ) : (
    <ScrollView
      style={styles.list}
      contentContainerStyle={{ paddingBottom: Spacing.four + tabBarSpace }}
      scrollIndicatorInsets={{ bottom: tabBarSpace }}>
      {shows('expense') && section(t('home.expenses'), totals.expense, groups.expense)}
      {shows('income') && section(t('home.income'), totals.income, groups.income)}
      {shows('transfer') && <TransfersSection range={range} scope={scope} money={money} />}
      {groups.expense.length === 0 && groups.income.length === 0 && !hasTransfers && (
        <View style={styles.empty}>
          <MaterialCommunityIcons
            name="receipt-text-outline"
            size={40}
            color={theme.textSecondary}
          />
          <Text color="textSecondary">{t('transactions.empty')}</Text>
        </View>
      )}
    </ScrollView>
  );

  if (twoColumns) {
    return (
      <Screen scrolls>
        {header}
        <TransactionSelectionProvider value={{ selectedId, select: setSelectedId }}>
          <View style={styles.columns}>
            <View style={styles.listColumn}>{list}</View>
            <View style={styles.detailColumn}>
              <TransactionDetail id={selectedId} onClose={() => setSelectedId(undefined)} />
            </View>
          </View>
        </TransactionSelectionProvider>
      </Screen>
    );
  }

  return (
    <Screen scrolls>
      {header}
      {list}
    </Screen>
  );
}

/** Transfers of the period (they don't count as expenses or income). */
function TransfersSection({
  range,
  scope,
  money,
}: {
  range: PeriodRange;
  scope: AccountScope;
  money: (minor: number) => string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const deleteTransaction = useDeleteTransaction();
  const { open, selectedId } = useOpenTransaction();
  const rows = useTransactionList({
    ...range,
    type: 'transfer',
    ...scope,
  });
  if (rows.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text variant="overline" color="textSecondary">
          {t('transfer.section')}
        </Text>
      </View>
      {rows.map(({ transaction: tx, account, toAccount }) => (
        <TransactionRow
          key={tx.id}
          title={`${account.name} → ${toAccount?.name ?? '—'}`}
          subtitle={tx.note ?? undefined}
          amount={money(tx.amount)}
          kind="transfer"
          icon="swap-horizontal"
          color={theme.textSecondary}
          deleteLabel={t('common.delete')}
          onPress={() => open(tx.id)}
          onDelete={() => deleteTransaction(tx)}
          selected={selectedId === tx.id}
        />
      ))}
    </View>
  );
}

/** Search results: all matching transactions, grouped by day. */
function SearchResults({
  search,
  range,
  scope,
  money,
  type,
}: {
  search: string;
  range: PeriodRange;
  scope: AccountScope;
  money: (minor: number) => string;
  type?: 'expense' | 'income' | 'transfer';
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const accounts = useAccounts();
  const tabBarSpace = useTabBarSpace();
  const rows = useTransactionList({
    ...range,
    ...scope,
    search,
    type,
  });
  const sections = useMemo(() => groupByDay(rows, (r) => r.transaction.date, signedAmount), [rows]);

  const signedMoney = (minor: number) =>
    minor > 0 ? `+${money(minor)}` : minor < 0 ? `−${money(-minor)}` : money(0);
  const dayLabel = (day: Date) => {
    if (isToday(day)) return t('transaction.today');
    if (isYesterday(day)) return t('transaction.yesterday');
    const label = format(day, 'EEEE d MMMM', { locale: dateLocale(i18n.language) });
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  return (
    <SectionList
      style={styles.list}
      sections={sections}
      keyExtractor={(r) => r.transaction.id}
      contentContainerStyle={{ paddingBottom: Spacing.four + tabBarSpace }}
      scrollIndicatorInsets={{ bottom: tabBarSpace }}
      stickySectionHeadersEnabled
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      renderSectionHeader={({ section }) => (
        <View style={[styles.daySectionHeader, { backgroundColor: theme.background }]}>
          <Text variant="overline" color="textSecondary">
            {dayLabel(section.day)}
          </Text>
          <Text variant="caption" color="textSecondary" style={styles.tabular}>
            {signedMoney(section.total)}
          </Text>
        </View>
      )}
      renderItem={({ item }) => (
        <DetailedTransactionRow item={item} money={money} showAccount={accounts.length > 1} />
      )}
      ListEmptyComponent={
        <View style={styles.empty}>
          <MaterialCommunityIcons name="magnify" size={40} color={theme.textSecondary} />
          <Text color="textSecondary">{t('transactions.emptyFiltered')}</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.three, paddingBottom: Spacing.two },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  balance: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: Spacing.two,
    borderRadius: Radius + 4,
    paddingVertical: Spacing.two + 4,
    paddingHorizontal: Spacing.three,
  },
  balanceLabel: { fontWeight: '500' },
  balanceAmount: { fontSize: 20, fontWeight: '700', ...TabularNums },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius,
    paddingHorizontal: Spacing.three,
  },
  searchInput: { flex: 1, paddingVertical: Spacing.two + 2, fontSize: 16 },
  flex: { flex: 1 },
  balanceInline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.two,
    borderRadius: Radius,
    paddingVertical: Spacing.two + 2,
    paddingHorizontal: Spacing.four,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2, borderRadius: 999 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  chipLabel: { fontWeight: '600' },
  columns: { flex: 1, flexDirection: 'row', gap: Spacing.three },
  listColumn: { flex: 1.1 },
  detailColumn: { flex: 1, paddingBottom: Spacing.three },
  list: { flex: 1, marginHorizontal: -Spacing.three },
  section: { marginTop: Spacing.two },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
  },
  daySectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  tabular: { ...TabularNums },
  empty: { alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.six },
});
