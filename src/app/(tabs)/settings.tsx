import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { NavRow, RowSeparator } from '@/components/ui/nav-row';
import { Screen, useTabBarSpace } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import type { Backup } from '@/db/backup';
import { db } from '@/db/client';
import { generateDemoTransactions } from '@/db/demo';
import { appVersion } from '@/features/about/changelog';
import { categoryActions } from '@/features/categories/hooks';
import { debtsSummary } from '@/features/debts/debts-chip';
import { useDebtTotals } from '@/features/debts/hooks';
import { useRecurringList } from '@/features/recurring/hooks';
import { authenticate } from '@/features/settings/app-lock';
import { useDataTransfer } from '@/features/settings/data-transfer';
import { useInstall } from '@/features/web/pwa';
import { useWideWeb } from '@/features/web/web-frames';
import { syncAction } from '@/features/sync/actions';
import { useSyncConfig } from '@/features/sync/hooks';
import { deviceLabel } from '@/features/sync/sync-manager';
import { useSyncStore } from '@/store/sync';
import { disconnect, syncNow } from '@/sync/sync';
import {
  useCurrency,
  useResetDatabase,
  useSetSetting,
  useSettings,
} from '@/features/settings/hooks';
import { deviceLocale } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import { normalizeShares } from '@/lib/groups';
import { formatMoney } from '@/lib/money';
import { normalizeStatsLayout, showFirst } from '@/lib/stats-layout';
import { Radius, Spacing } from '@/theme';

export default function SettingsScreen() {
  const wideWeb = useWideWeb();
  const { t } = useTranslation();
  const theme = useTheme();
  const settings = useSettings();
  const setSetting = useSetSetting();
  const resetDatabase = useResetDatabase();
  const { exportBackup, pickBackup, restore } = useDataTransfer();

  const run = async (action: () => Promise<unknown>, errorMessage: string) => {
    try {
      await action();
    } catch (e) {
      console.error(e);
      Alert.alert(errorMessage);
    }
  };

  const currency = useCurrency();
  const install = useInstall();
  const syncConfig = useSyncConfig();
  const syncStatus = useSyncStore((st) => st.status);
  const groupsEnabled = settings.groupsEnabled === true;

  // The first time groups are turned on: savings category and setup sheet
  const toggleGroups = async (value: boolean) => {
    const firstTime = settings.groupsEnabled === undefined;
    await setSetting('groupsEnabled', value);
    if (value && firstTime) {
      await categoryActions.ensureSavingsCategory(t('groups.savingsCategory'));
      // The groups section goes on top of Stats
      await setSetting(
        'statsLayout',
        showFirst(normalizeStatsLayout(settings.statsLayout), 'groups'),
      );
      router.push('/groups-setup');
    }
  };

  // Turning the lock on or off requires biometric confirmation
  const toggleLock = async (value: boolean) => {
    const result = await authenticate(t('lock.prompt'), t('common.cancel'));
    if (result === 'ok') return setSetting('appLock', value);
    if (result === 'unavailable')
      Alert.alert(t('settings.appLock'), t('settings.appLockUnavailable'));
  };

  const askRestore = async () => {
    let backup: Backup | null;
    try {
      backup = await pickBackup();
    } catch (e) {
      Alert.alert(t('settings.restoreError'), e instanceof Error ? e.message : undefined);
      return;
    }
    if (!backup) return;
    const chosen = backup;
    const doRestore = async () => {
      await restore(chosen);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t('settings.restoreDone'));
    };
    // Sync on: send the restored data to every device, or leave the sync
    if (syncConfig?.url) {
      Alert.alert(t('sync.restoreTitle'), t('sync.restoreMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('sync.restoreAll'),
          onPress: () =>
            syncAction(async () => {
              await restore(chosen);
              await syncNow(db, { deviceName: deviceLabel(), forceSnapshot: true }).catch(
                () => null, // offline: the changes are queued
              );
            }).then(
              () => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                Alert.alert(t('settings.restoreDone'));
              },
              (e) => Alert.alert(t('settings.restoreError'), String(e)),
            ),
        },
        {
          text: t('sync.restoreHere'),
          style: 'destructive',
          onPress: () =>
            syncAction(() => disconnect(db))
              .then(doRestore)
              .catch((e) => Alert.alert(t('settings.restoreError'), String(e))),
        },
      ]);
      return;
    }
    Alert.alert(
      t('settings.restoreConfirmTitle'),
      t('settings.restoreConfirmMessage', {
        date: new Date(chosen.exportedAt).toLocaleString(deviceLocale),
        count: chosen.data.transactions.length,
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.restore'),
          style: 'destructive',
          onPress: doRestore,
        },
      ],
    );
  };
  const recurringCount = useRecurringList().length;
  const debtTotals = useDebtTotals();
  const { version, build } = appVersion();
  const tabBarSpace = useTabBarSpace();
  const weekStart = settings.weekStart ?? 1;
  const languageLabel = {
    system: t('settings.languageSystem'),
    it: 'Italiano',
    en: 'English',
  }[settings.language ?? 'system'];

  const generateDemo = async () => {
    const start = Date.now();
    const count = await generateDemoTransactions(db);
    Alert.alert(`${count} transazioni demo in ${Date.now() - start} ms`);
  };

  const confirmReset = () =>
    Alert.alert(t('settings.resetConfirmTitle'), t('settings.resetConfirmMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.resetData'),
        style: 'destructive',
        onPress: async () => {
          await resetDatabase();
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Alert.alert(t('settings.resetDone'));
        },
      },
    ]);

  return (
    <Screen scrolls>
      <ScrollView
        // Wide web: a narrow column, so labels and values stay close together
        style={wideWeb && styles.wideScroll}
        contentContainerStyle={[
          styles.content,
          wideWeb && styles.wideContent,
          { paddingBottom: Spacing.four + tabBarSpace },
        ]}
        scrollIndicatorInsets={{ bottom: tabBarSpace }}>
        <Text variant="title">{t('settings.title')}</Text>

        <View style={styles.section}>
          <Text variant="overline" color="textSecondary">
            {t('settings.manage')}
          </Text>
          <Surface style={styles.listCard}>
            <NavRow
              title={t('categories.title')}
              onPress={() => router.push('/category')}
              leading={
                <MaterialCommunityIcons name="shape-outline" size={22} color={theme.primary} />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('accounts.title')}
              onPress={() => router.push('/account')}
              leading={
                <MaterialCommunityIcons name="wallet-outline" size={22} color={theme.primary} />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('recurring.title')}
              value={recurringCount ? String(recurringCount) : undefined}
              onPress={() => router.push('/recurring')}
              leading={<MaterialCommunityIcons name="repeat" size={22} color={theme.primary} />}
            />
          </Surface>
        </View>

        <View style={styles.section}>
          <Text variant="overline" color="textSecondary">
            {t('settings.preferences')}
          </Text>
          <Surface style={styles.listCard}>
            <NavRow
              title={t('settings.mainCurrency')}
              value={settings.currency ?? 'EUR'}
              onPress={() => router.push('/currency')}
              leading={
                <MaterialCommunityIcons name="cash-multiple" size={22} color={theme.primary} />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('settings.language')}
              value={languageLabel}
              onPress={() => router.push('/language')}
              leading={<MaterialCommunityIcons name="translate" size={22} color={theme.primary} />}
            />
            <RowSeparator />
            <View style={styles.block}>
              <Text style={styles.label}>{t('settings.theme')}</Text>
              <SegmentedControl
                options={[
                  { value: 'system', label: t('settings.themeSystem') },
                  { value: 'light', label: t('settings.themeLight') },
                  { value: 'dark', label: t('settings.themeDark') },
                ]}
                value={settings.theme ?? 'system'}
                onChange={(v) => setSetting('theme', v)}
              />
            </View>
            {/* No biometrics in the browser: the device lock protects it */}
            {Platform.OS !== 'web' && (
              <>
                <RowSeparator />
                <View style={styles.row}>
                  <MaterialCommunityIcons name="fingerprint" size={22} color={theme.primary} />
                  <Text style={[styles.label, styles.flex]}>{t('settings.appLock')}</Text>
                  <Switch
                    value={settings.appLock === true}
                    onValueChange={toggleLock}
                    accessibilityLabel={t('settings.appLock')}
                  />
                </View>
              </>
            )}
          </Surface>
        </View>

        <View style={styles.section}>
          <Text variant="overline" color="textSecondary">
            {t('groups.title')}
          </Text>
          <Surface style={styles.listCard}>
            <View style={styles.row}>
              <MaterialCommunityIcons name="chart-donut" size={22} color={theme.primary} />
              <Text style={[styles.label, styles.flex]}>{t('groups.title')}</Text>
              <Switch
                value={groupsEnabled}
                onValueChange={toggleGroups}
                accessibilityLabel={t('groups.title')}
              />
            </View>
            {groupsEnabled && (
              <>
                <RowSeparator />
                <NavRow
                  title={t('groups.split')}
                  value={normalizeShares(settings.groupShares).join(' / ')}
                  onPress={() => router.push('/group-shares')}
                  leading={
                    <MaterialCommunityIcons name="tune-variant" size={22} color={theme.primary} />
                  }
                />
                <RowSeparator />
                <NavRow
                  title={t('groups.referenceIncome')}
                  value={
                    settings.referenceIncome
                      ? formatMoney(settings.referenceIncome, currency, deviceLocale)
                      : t('groups.referenceIncomeNone')
                  }
                  onPress={() => router.push('/reference-income')}
                  leading={
                    <MaterialCommunityIcons name="cash-check" size={22} color={theme.primary} />
                  }
                />
                <RowSeparator />
                <View style={styles.row}>
                  <MaterialCommunityIcons name="home-outline" size={22} color={theme.primary} />
                  <Text style={[styles.label, styles.flex]}>{t('groups.showOnHome')}</Text>
                  <Switch
                    value={settings.groupsOnHome === true}
                    onValueChange={(v) => setSetting('groupsOnHome', v)}
                    accessibilityLabel={t('groups.showOnHome')}
                  />
                </View>
              </>
            )}
          </Surface>
          <Text variant="caption" color="textSecondary">
            {t('groups.hint')}
          </Text>
        </View>

        <View style={styles.section}>
          <Text variant="overline" color="textSecondary">
            {t('settings.periods')}
          </Text>
          <Surface style={styles.listCard}>
            <View style={styles.block}>
              <Text style={styles.label}>{t('settings.weekStart')}</Text>
              <SegmentedControl
                options={[
                  { value: '1', label: t('settings.monday') },
                  { value: '0', label: t('settings.sunday') },
                ]}
                value={String(weekStart)}
                onChange={(v) => setSetting('weekStart', v === '0' ? 0 : 1)}
              />
            </View>
            <RowSeparator />
            <NavRow
              title={t('settings.monthStart')}
              value={String(settings.monthStartDay ?? 1)}
              onPress={() => router.push('/month-start')}
              leading={
                <MaterialCommunityIcons name="calendar-start" size={22} color={theme.primary} />
              }
            />
          </Surface>
          <Text variant="caption" color="textSecondary">
            {t('settings.monthStartHint')}
          </Text>
        </View>

        {Platform.OS === 'web' && !install.installed && (
          <View style={styles.section}>
            <Text variant="overline" color="textSecondary">
              {t('web.app')}
            </Text>
            <Surface style={styles.listCard}>
              <NavRow
                title={t('web.installApp')}
                onPress={() => (install.canPrompt ? install.prompt() : router.push('/install'))}
                leading={
                  <MaterialCommunityIcons
                    name="cellphone-arrow-down"
                    size={22}
                    color={theme.primary}
                  />
                }
              />
            </Surface>
          </View>
        )}

        <View style={styles.section}>
          <Text variant="overline" color="textSecondary">
            {t('settings.data')}
          </Text>
          <Surface style={styles.listCard}>
            <NavRow
              title={t('debts.title')}
              subtitle={debtsSummary(t, debtTotals, currency)}
              onPress={() => router.push('/debts')}
              leading={
                <MaterialCommunityIcons name="hand-coin-outline" size={22} color={theme.primary} />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('settings.exportData')}
              onPress={() => router.push('/export')}
              leading={
                <MaterialCommunityIcons
                  name="file-export-outline"
                  size={22}
                  color={theme.primary}
                />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('settings.pdfReport')}
              onPress={() => router.push('/report')}
              leading={
                <MaterialCommunityIcons name="file-pdf-box" size={22} color={theme.primary} />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('settings.exportBackup')}
              onPress={() => run(exportBackup, t('settings.exportError'))}
              leading={
                <MaterialCommunityIcons
                  name="cloud-upload-outline"
                  size={22}
                  color={theme.primary}
                />
              }
            />
            <RowSeparator />
            <NavRow
              title={t('settings.restoreBackup')}
              onPress={askRestore}
              leading={
                <MaterialCommunityIcons
                  name="cloud-download-outline"
                  size={22}
                  color={theme.primary}
                />
              }
            />
          </Surface>
          <Text variant="caption" color="textSecondary">
            {t('settings.dataHint')}
            {Platform.OS === 'web' ? ` ${t('web.dataNote')}` : ''}
          </Text>
        </View>

        <View style={styles.section}>
          <Text variant="overline" color="textSecondary">
            {t('sync.title')}
          </Text>
          <Surface style={styles.listCard}>
            <NavRow
              title={t('sync.title')}
              value={
                !syncConfig?.url
                  ? undefined
                  : syncStatus === 'error'
                    ? t('sync.statusError')
                    : syncStatus === 'offline'
                      ? 'Offline'
                      : 'On'
              }
              onPress={() => router.push('/sync')}
              leading={
                <MaterialCommunityIcons
                  name={syncConfig?.url ? 'cloud-sync-outline' : 'cloud-off-outline'}
                  size={22}
                  color={theme.primary}
                />
              }
            />
          </Surface>
        </View>

        {__DEV__ && (
          <View style={styles.section}>
            <Text variant="overline" color="textSecondary">
              {t('settings.developer')}
            </Text>
            <Button
              title={t('settings.resetData')}
              color="expense"
              icon={
                <MaterialCommunityIcons name="delete-outline" size={20} color={theme.expense} />
              }
              onPress={confirmReset}
            />
            <Button
              title="Genera 10.000 transazioni demo"
              icon={
                <MaterialCommunityIcons
                  name="database-plus-outline"
                  size={20}
                  color={theme.primary}
                />
              }
              onPress={() => run(generateDemo, 'Errore nella generazione')}
            />
          </View>
        )}

        <Pressable
          onPress={() => router.push('/whats-new')}
          accessibilityRole="button"
          accessibilityLabel={t('about.versionLabel', { version })}
          hitSlop={8}
          style={({ pressed }) => [styles.version, pressed && { opacity: 0.6 }]}>
          <Text variant="caption" color="textSecondary">
            Budgie {version}
            {build ? ` (${build})` : ''}
          </Text>
          <MaterialCommunityIcons
            name="information-outline"
            size={16}
            color={theme.textSecondary}
          />
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  wideScroll: { marginHorizontal: -Spacing.three },
  wideContent: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
  },
  version: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  section: { gap: Spacing.two },
  listCard: { borderRadius: Radius + 4, paddingHorizontal: Spacing.three },
  // Same sizes as NavRow, to align rows and blocks in the same card
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three - 6,
  },
  block: { gap: Spacing.two, paddingVertical: Spacing.three },
  label: { fontWeight: '500' },
  flex: { flex: 1 },
});
