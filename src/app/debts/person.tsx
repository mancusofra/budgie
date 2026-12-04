import { format } from 'date-fns';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { RowSeparator } from '@/components/ui/nav-row';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { repos } from '@/db/client';
import { remainingOf } from '@/db/repositories';
import type { Debt, DebtDirection } from '@/db/schema';
import { usePersonDebts } from '@/features/debts/hooks';
import { PersonAvatar } from '@/features/debts/person-avatar';
import { useCurrency } from '@/features/settings/hooks';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { dateLocale, deviceLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { Radius, Spacing, TabularNums } from '@/theme';

/** One person: their items, what is still open, and "paid back". */
export default function PersonDebtsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ direction?: string; person?: string }>();
  const direction: DebtDirection = params.direction === 'owe' ? 'owe' : 'owed';
  const person = params.person ?? '';
  const header = useStackHeader(person);
  const currency = useCurrency();
  const { open, settled, remaining } = usePersonDebts(direction, person);
  const color = direction === 'owed' ? theme.income : theme.expense;
  const money = (minor: number) => formatMoney(minor, currency, deviceLocale);
  const day = (date: Date) => format(date, 'd MMM yyyy', { locale: dateLocale(i18n.language) });
  const owed = direction === 'owed';

  const settleAll = () =>
    Alert.alert(
      t('debts.settleConfirm'),
      t('debts.settleMessage', { person, amount: money(remaining) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: owed ? t('debts.repaidAllOwed') : t('debts.repaidAllOwe'),
          onPress: async () => {
            await repos.debts.settlePerson(direction, person);
            router.back();
          },
        },
      ],
    );

  const row = (d: Debt, closed: boolean) => {
    const caption = closed
      ? t('debts.settledOn', { date: day(d.settledAt ?? d.date) })
      : d.repaid > 0
        ? `${day(d.date)} · ${t('debts.repaidOf', { repaid: money(d.repaid), amount: money(d.amount) })}`
        : day(d.date);
    return (
      <Pressable
        onPress={() => router.push({ pathname: '/debts/edit', params: { id: d.id } })}
        accessibilityRole="button"
        style={({ pressed }) => [styles.row, closed && styles.closed, pressed && styles.pressed]}>
        <View style={styles.texts}>
          <Text numberOfLines={1} style={[styles.name, closed && styles.struck]}>
            {d.note || (owed ? t('debts.owesYou') : t('debts.youOwe'))}
          </Text>
          <Text variant="caption" color="textSecondary" numberOfLines={1}>
            {caption}
          </Text>
        </View>
        <Text
          style={[
            styles.amount,
            { color: closed ? theme.textSecondary : color },
            closed && styles.struck,
          ]}>
          {money(closed ? d.amount : remainingOf(d))}
        </Text>
      </Pressable>
    );
  };

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.four }]}>
        <Surface style={styles.card}>
          <View style={styles.head}>
            <PersonAvatar name={person} size={44} />
            <View style={styles.texts}>
              <Text variant="caption" color="textSecondary">
                {owed ? t('debts.owesYou') : t('debts.youOwe')}
              </Text>
              <Text style={[styles.total, { color }]}>{money(remaining)}</Text>
            </View>
          </View>
        </Surface>

        {open.length + settled.length > 0 && (
          <Surface style={styles.list}>
            {[
              ...open.map((d) => [d, false] as const),
              ...settled.map((d) => [d, true] as const),
            ].map(([d, closed], i) => (
              <View key={d.id}>
                {i > 0 && <RowSeparator />}
                {row(d, closed)}
              </View>
            ))}
          </Surface>
        )}

        {remaining > 0 && (
          <View style={styles.actions}>
            <Button
              title={owed ? t('debts.repaidAllOwed') : t('debts.repaidAllOwe')}
              filled
              onPress={settleAll}
            />
            <Button
              title={owed ? t('debts.repaidPartOwed') : t('debts.repaidPartOwe')}
              onPress={() =>
                router.push({ pathname: '/debts/repay', params: { direction, person } })
              }
            />
          </View>
        )}
        <Button
          title={t('debts.add')}
          onPress={() => router.push({ pathname: '/debts/edit', params: { direction, person } })}
        />
        <Text variant="caption" color="textSecondary" style={styles.hint}>
          {t('debts.noTransactionsHint')}
        </Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  card: { borderRadius: Radius + 4, padding: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  total: { fontSize: 28, lineHeight: 34, fontWeight: '700', ...TabularNums },
  list: { borderRadius: Radius + 4, paddingHorizontal: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three - 4,
  },
  closed: { opacity: 0.7 },
  pressed: { opacity: 0.6 },
  texts: { flex: 1, gap: 2 },
  name: { fontWeight: '500' },
  amount: { fontWeight: '600', ...TabularNums },
  struck: { textDecorationLine: 'line-through' },
  actions: { gap: Spacing.two },
  hint: { textAlign: 'center', paddingHorizontal: Spacing.three },
});
