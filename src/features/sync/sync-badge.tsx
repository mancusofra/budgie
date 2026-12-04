import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';

import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/hooks/use-theme';
import { useSyncStore } from '@/store/sync';
import { Spacing } from '@/theme';

/**
 * Home: a round cloud button next to the transfer one, only while sync is on.
 * Synced: tap = sync now, long press = the Sync screen. Syncing: the arrows
 * spin. Offline or error: the changes waiting, tap = the Sync screen to explain.
 */
export function SyncBadge() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { status, pending, request } = useSyncStore();
  if (status === 'off') return null;

  const trouble = status === 'offline' || status === 'error';
  const error = status === 'error';
  const label = error
    ? t('sync.badge', { status: t('sync.statusError') })
    : status === 'offline'
      ? t('sync.badge', { status: t('sync.statusOffline', { count: pending }) })
      : t('sync.syncButton');
  const openSync = () => router.push('/sync');

  return (
    <Pressable
      onPress={trouble ? openSync : request}
      onLongPress={openSync}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}>
      <Surface interactive style={[styles.round, trouble && pending > 0 && styles.wide]}>
        {status === 'syncing' ? (
          <Spinning>
            <MaterialCommunityIcons name="sync" size={20} color={theme.primary} />
          </Spinning>
        ) : (
          <MaterialCommunityIcons
            name={
              error ? 'cloud-alert-outline' : trouble ? 'cloud-off-outline' : 'cloud-check-outline'
            }
            size={20}
            color={error ? theme.expense : trouble ? theme.warning : theme.textSecondary}
          />
        )}
        {trouble && !error && pending > 0 && <Text style={styles.count}>{pending}</Text>}
      </Surface>
    </Pressable>
  );
}

/** Turns its content round and round while mounted. */
function Spinning({ children }: { children: React.ReactNode }) {
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <Animated.View style={{ transform: [{ rotate }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  round: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    height: 40,
    minWidth: 40,
    borderRadius: 20,
  },
  wide: { paddingHorizontal: Spacing.two + 2 },
  count: { fontWeight: '600', fontSize: 14 },
});
