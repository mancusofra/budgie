import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { NavRow, RowSeparator } from '@/components/ui/nav-row';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { db } from '@/db/client';
import { syncAction, syncErrorMessage, timeAgo } from '@/features/sync/actions';
import { serverHost, useConfirmIdentity, useSyncConfig } from '@/features/sync/hooks';
import { deviceLabel } from '@/features/sync/sync-manager';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { useSyncStore } from '@/store/sync';
import { changeCode, createVault, disconnect } from '@/sync/sync';
import { Radius, Spacing } from '@/theme';

export default function SyncScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const header = useStackHeader(t('sync.title'));
  const config = useSyncConfig();

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {config === null ? null : config.url ? <Connected url={config.url} /> : <NotConnected />}
      </ScrollView>
    </>
  );
}

function NotConnected() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!url.trim()) return Alert.alert(t('sync.errorInvalidUrl'));
    setBusy(true);
    try {
      await syncAction(() => createVault(db, url, { deviceName: deviceLabel() }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.push('/sync/pair');
    } catch (e) {
      Alert.alert(t('sync.title'), syncErrorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text color="textSecondary">{t('sync.intro')}</Text>
      <View style={styles.section}>
        <Text variant="overline" color="textSecondary">
          {t('sync.server')}
        </Text>
        <Surface style={styles.inputBox}>
          <MaterialCommunityIcons name="server-network" size={20} color={theme.textSecondary} />
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder={t('sync.serverPlaceholder')}
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            inputMode="url"
            style={[styles.input, { color: theme.text }]}
            accessibilityLabel={t('sync.server')}
          />
        </Surface>
        <Text variant="caption" color="textSecondary">
          {t('sync.serverHint')}
        </Text>
      </View>
      <Surface style={styles.listCard}>
        <NavRow
          title={t('sync.create')}
          subtitle={t('sync.createHint')}
          onPress={busy ? () => {} : create}
          leading={
            busy ? (
              <ActivityIndicator color={theme.primary} />
            ) : (
              <MaterialCommunityIcons name="safe" size={22} color={theme.primary} />
            )
          }
        />
        <RowSeparator />
        <NavRow
          title={t('sync.join')}
          subtitle={t('sync.joinHint')}
          onPress={() => router.push('/sync/join')}
          leading={<MaterialCommunityIcons name="qrcode-scan" size={22} color={theme.primary} />}
        />
      </Surface>
    </>
  );
}

function Connected({ url }: { url: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { status, problem, lastSyncAt, pending } = useSyncStore();
  const confirmIdentity = useConfirmIdentity();

  const statusText =
    status === 'syncing'
      ? t('sync.statusSyncing')
      : status === 'offline'
        ? t('sync.statusOffline', { count: pending })
        : status === 'error'
          ? t('sync.statusError')
          : lastSyncAt
            ? t('sync.statusIdle', { when: timeAgo(t, lastSyncAt) })
            : t('sync.statusNever');
  const statusColor =
    status === 'error' ? theme.expense : status === 'offline' ? theme.warning : theme.income;

  const leave = () =>
    syncAction(() => disconnect(db)).catch((e) =>
      Alert.alert(t('sync.title'), syncErrorMessage(t, e)),
    );

  const confirmDisconnect = () =>
    Alert.alert(t('sync.disconnectTitle'), t('sync.disconnectMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('sync.disconnect'), style: 'destructive', onPress: leave },
    ]);

  const pair = async () => {
    if (await confirmIdentity()) router.push('/sync/pair');
  };

  const confirmChangeCode = async () => {
    if (!(await confirmIdentity())) return;
    Alert.alert(t('sync.changeCodeTitle'), t('sync.changeCodeMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('sync.changeCode'),
        style: 'destructive',
        onPress: async () => {
          try {
            await syncAction(() => changeCode(db, { deviceName: deviceLabel() }));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert(t('sync.changeCodeDone'));
            router.push('/sync/pair');
          } catch (e) {
            Alert.alert(t('sync.title'), syncErrorMessage(t, e));
          }
        },
      },
    ]);
  };

  // The vault was replaced on another device, or this one was disconnected
  if (problem === 'code-changed' || problem === 'disconnected') {
    const changed = problem === 'code-changed';
    return (
      <Surface style={styles.problem}>
        <MaterialCommunityIcons name="key-alert-outline" size={28} color={theme.warning} />
        <Text variant="subtitle">
          {changed ? t('sync.codeChangedTitle') : t('sync.disconnectedTitle')}
        </Text>
        <Text color="textSecondary">
          {changed ? t('sync.codeChangedMessage') : t('sync.disconnectedMessage')}
        </Text>
        <Button
          filled
          title={t('sync.relink')}
          onPress={async () => {
            await leave();
            router.push('/sync/join');
          }}
        />
        <Button title={t('sync.workOffline')} onPress={leave} />
      </Surface>
    );
  }

  return (
    <>
      <Surface style={styles.status}>
        {status === 'syncing' ? (
          <ActivityIndicator color={theme.primary} />
        ) : (
          <MaterialCommunityIcons
            name={
              status === 'error'
                ? 'cloud-alert-outline'
                : status === 'offline'
                  ? 'cloud-off-outline'
                  : 'cloud-check-outline'
            }
            size={24}
            color={statusColor}
          />
        )}
        <View style={styles.flex}>
          <Text style={styles.statusText}>{statusText}</Text>
          {status === 'offline' && (
            <Text variant="caption" color="textSecondary">
              {t('sync.offlineHint')}
            </Text>
          )}
          {status === 'error' && problem === 'clock' && (
            <Text variant="caption" color="textSecondary">
              {t('sync.clockError')}
            </Text>
          )}
        </View>
      </Surface>

      <View style={styles.section}>
        <Text variant="overline" color="textSecondary">
          {t('sync.vault')}
        </Text>
        <Surface style={styles.listCard}>
          <NavRow
            title={t('sync.syncNow')}
            onPress={() => useSyncStore.getState().request()}
            leading={<MaterialCommunityIcons name="sync" size={22} color={theme.primary} />}
          />
          <RowSeparator />
          <NavRow
            title={t('sync.pair')}
            value="QR"
            onPress={pair}
            leading={<MaterialCommunityIcons name="qrcode" size={22} color={theme.primary} />}
          />
          <RowSeparator />
          <NavRow
            title={t('sync.devices')}
            onPress={() => router.push('/sync/devices')}
            leading={<MaterialCommunityIcons name="devices" size={22} color={theme.primary} />}
          />
        </Surface>
      </View>

      <View style={styles.section}>
        <Text variant="overline" color="textSecondary">
          {t('sync.security')}
        </Text>
        <Surface style={styles.listCard}>
          <NavRow
            title={t('sync.changeCode')}
            onPress={confirmChangeCode}
            leading={<MaterialCommunityIcons name="key-change" size={22} color={theme.primary} />}
          />
          <RowSeparator />
          <NavRow
            title={t('sync.disconnect')}
            onPress={confirmDisconnect}
            leading={<MaterialCommunityIcons name="link-off" size={22} color={theme.expense} />}
          />
        </Surface>
      </View>

      <Text variant="caption" color="textSecondary" style={styles.footer}>
        {t('sync.serverFooter', { host: serverHost(url) })}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.four },
  section: { gap: Spacing.two },
  listCard: { borderRadius: Radius + 4, paddingHorizontal: Spacing.three },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius + 4,
    paddingHorizontal: Spacing.three,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: Spacing.three },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius + 4,
    padding: Spacing.three,
  },
  statusText: { fontWeight: '600' },
  problem: { gap: Spacing.three, borderRadius: Radius + 4, padding: Spacing.four },
  footer: { textAlign: 'center' },
  flex: { flex: 1, gap: Spacing.half },
});
