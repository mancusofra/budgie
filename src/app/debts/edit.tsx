import { startOfDay } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AmountField } from '@/components/ui/amount-field';
import { AmountPad } from '@/components/ui/amount-pad';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { NoteField } from '@/components/ui/note-field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { repos } from '@/db/client';
import type { Debt, DebtDirection } from '@/db/schema';
import { useDebt, usePeople } from '@/features/debts/hooks';
import { useCurrency } from '@/features/settings/hooks';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { decimalSeparator } from '@/i18n';
import { withAlpha } from '@/lib/color';
import { applyKey, evaluate, minorToExpression } from '@/lib/expression';
import { Radius, Spacing } from '@/theme';

/** New debt (?direction=&person=) or an existing one (?id=). */
export default function DebtEditScreen() {
  const params = useLocalSearchParams<{ id?: string; direction?: string; person?: string }>();
  const debt = useDebt(params.id);
  if (params.id) {
    // Loading, or deleted from another device meanwhile
    if (!debt) return null;
    return <DebtForm key={debt.id} debt={debt} />;
  }
  return (
    <DebtForm
      direction={params.direction === 'owe' ? 'owe' : 'owed'}
      person={params.person ?? ''}
    />
  );
}

function DebtForm({
  debt,
  direction: initialDirection = 'owed',
  person: initialPerson = '',
}: {
  debt?: Debt;
  direction?: DebtDirection;
  person?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const header = useStackHeader(debt ? t('debts.edit') : t('debts.add'));
  const currency = useCurrency();
  const people = usePeople();

  const [direction, setDirection] = useState<DebtDirection>(debt?.direction ?? initialDirection);
  const [person, setPerson] = useState(debt?.person ?? initialPerson);
  const [expr, setExpr] = useState(debt ? minorToExpression(debt.amount, currency) : '');
  const [padOpen, setPadOpen] = useState(!!initialPerson && !debt);
  const [note, setNote] = useState(debt?.note ?? '');
  const [date, setDate] = useState(debt?.date ?? startOfDay(new Date()));
  const [error, setError] = useState<string>();

  const typed = person.trim().toLocaleLowerCase();
  const suggestions = typed
    ? people.filter(
        (p) => p.toLocaleLowerCase().startsWith(typed) && p.toLocaleLowerCase() !== typed,
      )
    : people;

  const fail = (message: string) => {
    setError(message);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const save = async () => {
    if (!person.trim()) return fail(t('debts.nameRequired'));
    const amount = evaluate(expr, currency);
    if (!amount || amount <= 0) return fail(t('transaction.invalidAmount'));
    if (debt) await repos.debts.update(debt.id, { person, amount, note, date });
    else await repos.debts.create({ direction, person, amount, note, date });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const remove = () =>
    debt &&
    Alert.alert(t('debts.deleteConfirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          await repos.debts.remove(debt.id);
          router.back();
        },
      },
    ]);

  const color = direction === 'owed' ? theme.income : theme.expense;

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => setPadOpen(false)}>
        {!debt && (
          <SegmentedControl
            options={[
              { value: 'owed', label: t('debts.dirOwed') },
              { value: 'owe', label: t('debts.dirOwe') },
            ]}
            value={direction}
            onChange={setDirection}
          />
        )}

        <Surface style={styles.card}>
          <Text variant="overline" color="textSecondary">
            {t('debts.person')}
          </Text>
          <TextInput
            value={person}
            onChangeText={(v) => {
              setPerson(v);
              setError(undefined);
            }}
            placeholder={t('debts.personPlaceholder')}
            placeholderTextColor={theme.textSecondary}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            maxLength={40}
            autoFocus={!debt && !initialPerson}
            autoCapitalize="words"
            accessibilityLabel={t('debts.person')}
            onFocus={() => setPadOpen(false)}
          />
          {suggestions.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled">
              <View style={styles.suggestions}>
                {suggestions.slice(0, 8).map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => {
                      setPerson(p);
                      setError(undefined);
                      setPadOpen(true);
                    }}
                    accessibilityRole="button"
                    style={[
                      styles.suggestion,
                      { backgroundColor: withAlpha(theme.primary, 0.12) },
                    ]}>
                    <Text style={[styles.suggestionText, { color: theme.primary }]}>{p}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          )}
        </Surface>

        <Surface style={styles.card}>
          <Text variant="overline" color="textSecondary">
            {t('csv.amount')}
          </Text>
          <AmountField
            expr={expr}
            active={padOpen}
            onPress={() => setPadOpen(true)}
            suffix={currency}
            color={color}
            size={26}
            accessibilityLabel={t('csv.amount')}
          />
          {error && <Text style={{ color: theme.expense }}>{error}</Text>}
          <NoteField
            value={note}
            onChangeText={setNote}
            onFocus={() => setPadOpen(false)}
            placeholder={t('debts.forWhat')}
            style={{ backgroundColor: theme.background }}
          />
          <DateField label={t('debts.date')} value={date} onChange={setDate} />
        </Surface>

        {debt?.settledAt && (
          <Button
            title={t('debts.reopen')}
            onPress={async () => {
              await repos.debts.reopen(debt.id);
              router.back();
            }}
          />
        )}
        {debt && <Button title={t('debts.delete')} color="expense" onPress={remove} />}
        <Text variant="caption" color="textSecondary" style={styles.hint}>
          {t('debts.separateHint')}
        </Text>
      </ScrollView>
      <View
        style={[
          styles.footer,
          { backgroundColor: theme.background, paddingBottom: insets.bottom + Spacing.three },
        ]}>
        {padOpen ? (
          <AmountPad
            onKey={(key) => {
              setError(undefined);
              setExpr((e) => applyKey(e, key, currency));
            }}
            onDone={() => setPadOpen(false)}
            decimalSeparator={decimalSeparator}
            labels={{
              backspace: t('keypad.backspace'),
              comma: t('keypad.comma'),
              done: t('stats.done'),
            }}
          />
        ) : (
          <Button title={t('common.save')} filled onPress={save} />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  card: { borderRadius: Radius + 4, padding: Spacing.three, gap: Spacing.two },
  input: {
    fontSize: 17,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestions: { flexDirection: 'row', gap: Spacing.two },
  suggestion: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  suggestionText: { fontWeight: '600' },
  hint: { textAlign: 'center' },
  footer: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
});
