import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RowSeparator } from '@/components/ui/nav-row';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import type { DebtDirection } from '@/db/schema';
import { useDebts } from '@/features/debts/hooks';
import { PersonAvatar } from '@/features/debts/person-avatar';
import { useCurrency } from '@/features/settings/hooks';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { dateLocale, deviceLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { Radius, Spacing, TabularNums } from '@/theme';

/** "Crediti e debiti": who owes me and whom I owe, by person. Never part of balances. */
export default function DebtsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const header = useStackHeader(t('debts.title'));
  const currency = useCurrency();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<DebtDirection>(params.tab === 'owe' ? 'owe' : 'owed');
  const [showClosed, setShowClosed] = useState(false);
  const { loaded, people, settled, total } = useDebts(tab);
  const color = tab === 'owed' ? theme.income : theme.expense;
  const money = (minor: number) => formatMoney(minor, currency, deviceLocale);
  const day = (date: Date) => format(date, 'd MMM', { locale: dateLocale(i18n.language) });

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}>
        <SegmentedControl
          options={[
            { value: 'owed', label: t('debts.owedTab') },
            { value: 'owe', label: t('debts.oweTab') },
          ]}
          value={tab}
          onChange={setTab}
        />

        <Surface style={styles.card}>
          <Text variant="caption" color="textSecondary">
            {tab === 'owed' ? t('debts.owedTotal') : t('debts.oweTotal')}
          </Text>
          <Text style={[styles.total, { color }]}>{money(total)}</Text>
          <Text variant="caption" color="textSecondary">
            {t('debts.separateHint')}
          </Text>
        </Surface>

        {loaded && people.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons
              name="hand-coin-outline"
              size={40}
              color={theme.textSecondary}
            />
            <Text variant="subtitle">
              {tab === 'owed' ? t('debts.emptyOwed') : t('debts.emptyOwe')}
            </Text>
            <Text color="textSecondary" style={styles.center}>
              {t('debts.emptyHint')}
            </Text>
          </View>
        ) : (
          people.length > 0 && (
            <Surface style={styles.list}>
              {people.map((p, i) => (
                <View key={p.person}>
                  {i > 0 && <RowSeparator />}
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/debts/person',
                        params: { direction: tab, person: p.person },
                      })
                    }
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                    <PersonAvatar name={p.person} />
                    <View style={styles.texts}>
                      <Text numberOfLines={1} style={styles.name}>
                        {p.person}
                      </Text>
                      <Text variant="caption" color="textSecondary" numberOfLines={1}>
                        {p.items.length === 1
                          ? [p.items[0].note, day(p.items[0].date)].filter(Boolean).join(' · ')
                          : `${t('debts.items', { count: p.items.length })} · ${t('debts.since', {
                              date: day(p.items[0].date),
                            })}`}
                      </Text>
                    </View>
                    <Text style={[styles.amount, { color }]}>{money(p.remaining)}</Text>
                  </Pressable>
                </View>
              ))}
            </Surface>
          )
        )}

        {settled.length > 0 && (
          <>
            <Pressable
              onPress={() => setShowClosed((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showClosed }}
              style={styles.closedHeader}>
              <Text variant="overline" color="textSecondary" style={styles.flex}>
                {t('debts.closed', { count: settled.length })}
              </Text>
              <MaterialCommunityIcons
                name={showClosed ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={theme.textSecondary}
              />
            </Pressable>
            {showClosed && (
              <Surface style={styles.list}>
                {settled.map((d, i) => (
                  <View key={d.id}>
                    {i > 0 && <RowSeparator />}
                    <Pressable
                      onPress={() => router.push({ pathname: '/debts/edit', params: { id: d.id } })}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.row,
                        styles.closed,
                        pressed && styles.pressed,
                      ]}>
                      <PersonAvatar name={d.person} />
                      <View style={styles.texts}>
                        <Text numberOfLines={1} style={styles.name}>
                          {d.person}
                          {d.note ? ` · ${d.note}` : ''}
                        </Text>
                        <Text variant="caption" color="textSecondary" numberOfLines={1}>
                          {t('debts.settledOn', { date: day(d.settledAt ?? d.date) })}
                        </Text>
                      </View>
                      <Text style={[styles.amount, styles.struck]} color="textSecondary">
                        {money(d.amount)}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </Surface>
            )}
          </>
        )}
      </ScrollView>

      <Pressable
        onPress={() => router.push({ pathname: '/debts/edit', params: { direction: tab } })}
        accessibilityRole="button"
        accessibilityLabel={t('debts.add')}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: theme.primary, bottom: insets.bottom + Spacing.four },
          pressed && styles.pressed,
        ]}>
        <MaterialCommunityIcons name="plus" size={28} color={theme.textOnColor} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  card: { borderRadius: Radius + 4, padding: Spacing.three, gap: Spacing.one },
  total: { fontSize: 30, lineHeight: 36, fontWeight: '700', ...TabularNums },
  list: { borderRadius: Radius + 4, paddingHorizontal: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three - 4,
  },
  pressed: { opacity: 0.6 },
  closed: { opacity: 0.7 },
  texts: { flex: 1, gap: 2 },
  name: { fontWeight: '500' },
  amount: { fontWeight: '600', ...TabularNums },
  struck: { textDecorationLine: 'line-through' },
  closedHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.one },
  flex: { flex: 1 },
  empty: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.five,
    paddingHorizontal: Spacing.three,
  },
  center: { textAlign: 'center', alignSelf: 'stretch' },
  fab: {
    position: 'absolute',
    right: Spacing.four,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
});
