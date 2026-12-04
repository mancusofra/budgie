import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AmountField } from '@/components/ui/amount-field';
import { AmountPad } from '@/components/ui/amount-pad';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { repos } from '@/db/client';
import type { DebtDirection } from '@/db/schema';
import { usePersonDebts } from '@/features/debts/hooks';
import { useCurrency } from '@/features/settings/hooks';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { decimalSeparator, deviceLocale } from '@/i18n';
import { applyKey, evaluate } from '@/lib/expression';
import { formatMoney } from '@/lib/money';
import { Radius, Spacing } from '@/theme';

/** Part of a person's debt paid back: taken off their oldest items first. */
export default function RepayScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ direction?: string; person?: string }>();
  const direction: DebtDirection = params.direction === 'owe' ? 'owe' : 'owed';
  const person = params.person ?? '';
  const header = useStackHeader(person);
  const currency = useCurrency();
  const { remaining } = usePersonDebts(direction, person);
  const [expr, setExpr] = useState('');
  const [error, setError] = useState<string>();

  const save = async () => {
    const amount = evaluate(expr, currency);
    if (!amount || amount <= 0) {
      setError(t('transaction.invalidAmount'));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    await repos.debts.repayPerson(direction, person, amount);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}>
        <Surface style={styles.card}>
          <Text variant="overline" color="textSecondary">
            {t('debts.repayTitle')}
          </Text>
          <AmountField
            expr={expr}
            active
            onPress={() => {}}
            suffix={currency}
            color={direction === 'owed' ? theme.income : theme.expense}
            size={30}
            accessibilityLabel={t('debts.repayTitle')}
          />
          {error && <Text style={{ color: theme.expense }}>{error}</Text>}
          <Text variant="caption" color="textSecondary">
            {`${direction === 'owed' ? t('debts.owesYou') : t('debts.youOwe')}: ${formatMoney(
              remaining,
              currency,
              deviceLocale,
            )}`}
          </Text>
          <Text variant="caption" color="textSecondary">
            {t('debts.repayHint')}
          </Text>
        </Surface>
      </ScrollView>
      <View
        style={[
          styles.footer,
          { backgroundColor: theme.background, paddingBottom: insets.bottom + Spacing.three },
        ]}>
        <AmountPad
          onKey={(key) => {
            setError(undefined);
            setExpr((e) => applyKey(e, key, currency));
          }}
          onDone={save}
          decimalSeparator={decimalSeparator}
          labels={{
            backspace: t('keypad.backspace'),
            comma: t('keypad.comma'),
            done: t('common.save'),
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  card: { borderRadius: Radius + 4, padding: Spacing.three, gap: Spacing.two },
  footer: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
});
