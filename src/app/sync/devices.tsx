import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { RowSeparator } from '@/components/ui/nav-row';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { db } from '@/db/client';
import { syncErrorMessage, timeAgo } from '@/features/sync/actions';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import type { RemoteDevice } from '@/sync/client';
import { disconnectDevice, listDevices } from '@/sync/sync';
import { Radius, Spacing } from '@/theme';

/** Devices connected to the vault, with "disconnect" for the others. */
export default function DevicesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const header = useStackHeader(t('sync.devices'));
  const [devices, setDevices] = useState<RemoteDevice[] | null>(null);
  const [error, setError] = useState<string>();

  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    listDevices(db).then(
      (list) => {
        if (cancelled) return;
        setError(undefined);
        // This device first, then the most recently seen
        setDevices(
          [...list].sort(
            (a, b) => Number(b.current) - Number(a.current) || b.lastSeen - a.lastSeen,
          ),
        );
      },
      (e) => !cancelled && setError(syncErrorMessage(t, e)),
    );
    return () => {
      cancelled = true;
    };
  }, [version, t]);

  const confirmDisconnect = (device: RemoteDevice) => {
    const name = device.name || t('sync.unnamed');
    Alert.alert(t('sync.disconnectDeviceTitle', { name }), t('sync.devicesHint'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('sync.disconnectDevice'),
        style: 'destructive',
        onPress: async () => {
          try {
            await disconnectDevice(db, device.id);
            load();
          } catch (e) {
            Alert.alert(t('sync.devices'), syncErrorMessage(t, e));
          }
        },
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}>
        {error ? (
          <Text color="textSecondary">{error}</Text>
        ) : !devices ? (
          <ActivityIndicator color={theme.primary} />
        ) : (
          <Surface style={styles.card}>
            {devices.map((device, i) => (
              <View key={device.id}>
                {i > 0 && <RowSeparator />}
                <View style={styles.row}>
                  <MaterialCommunityIcons
                    name={device.current ? 'cellphone-check' : 'cellphone-link'}
                    size={22}
                    color={device.blocked ? theme.textSecondary : theme.primary}
                  />
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>
                      {device.name || t('sync.unnamed')}
                    </Text>
                    <Text variant="caption" color="textSecondary">
                      {device.current
                        ? `${t('sync.thisDevice')} · ${t('sync.justNow')}`
                        : device.blocked
                          ? t('sync.blocked')
                          : t('sync.lastSeen', { when: timeAgo(t, device.lastSeen) })}
                    </Text>
                  </View>
                  {!device.current && !device.blocked && (
                    <Button
                      title={t('sync.disconnectDevice')}
                      color="expense"
                      onPress={() => confirmDisconnect(device)}
                    />
                  )}
                </View>
              </View>
            ))}
          </Surface>
        )}
        <Text variant="caption" color="textSecondary">
          {t('sync.devicesHint')}
        </Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  card: { borderRadius: Radius + 4, paddingHorizontal: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three - 2,
  },
  name: { fontWeight: '500' },
  flex: { flex: 1, gap: Spacing.half },
});
