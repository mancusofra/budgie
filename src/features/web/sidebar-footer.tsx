import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { timeAgo } from '@/features/sync/actions';
import { useTheme } from '@/hooks/use-theme';
import { useSyncStore } from '@/store/sync';
import { Radius, Spacing } from '@/theme';

import { useUpdateStore } from './pwa';

/** Re-renders every half minute, so "2 min ago" stays true. */
function useTick(ms = 30_000) {
  const [, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
}

/**
 * Sidebar: sync state (synced = tap to sync now; offline or error = the Sync
 * screen), only while sync is on. `compact` = icon only (narrow sidebar).
 */
export function SidebarSync({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { status, pending, lastSyncAt, request } = useSyncStore();
  useTick();
  if (status === 'off') return null;

  const color =
    status === 'error' ? theme.expense : status === 'offline' ? theme.warning : theme.income;
  const label =
    status === 'syncing'
      ? t('sync.statusSyncing')
      : status === 'offline'
        ? t('sync.statusOffline', { count: pending })
        : status === 'error'
          ? t('sync.statusError')
          : lastSyncAt
            ? t('sync.statusIdle', { when: timeAgo(t, lastSyncAt) })
            : t('sync.statusNever');
  const idle = status === 'idle';

  return (
    <Pressable
      onPress={idle ? request : () => router.push('/sync')}
      onLongPress={() => router.push('/sync')}
      accessibilityRole="button"
      accessibilityLabel={idle ? `${label}. ${t('sync.syncNow')}` : label}
      style={[
        styles.card,
        compact && styles.compact,
        { backgroundColor: theme.backgroundElement },
      ]}>
      {status === 'syncing' ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <View style={[styles.dot, { backgroundColor: color }]} />
      )}
      {!compact && (
        <>
          <Text variant="caption" numberOfLines={2} style={styles.flex}>
            {label}
          </Text>
          {idle && <MaterialCommunityIcons name="sync" size={16} color={theme.textSecondary} />}
        </>
      )}
    </Pressable>
  );
}

/** Sidebar: a new version is ready (in place of the floating banner). */
export function SidebarUpdate({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { available, dismissed, apply, dismiss } = useUpdateStore();
  if (!available || dismissed) return null;

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.card,
        compact && styles.compact,
        { backgroundColor: theme.backgroundSelected },
      ]}>
      <Pressable
        onPress={apply}
        accessibilityRole="button"
        accessibilityLabel={`${t('web.updateAvailable')}. ${t('web.update')}`}
        style={styles.update}>
        <MaterialCommunityIcons name="update" size={18} color={theme.primary} />
        {!compact && (
          <Text variant="caption" numberOfLines={2} style={styles.flex}>
            {t('web.updateAvailable')} ·{' '}
            <Text variant="caption" style={{ color: theme.primary, fontWeight: '700' }}>
              {t('web.update')}
            </Text>
          </Text>
        )}
      </Pressable>
      {!compact && (
        <Pressable
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel={t('web.later')}
          hitSlop={8}>
          <MaterialCommunityIcons name="close" size={16} color={theme.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two + 2,
    borderRadius: Radius,
  },
  compact: { justifyContent: 'center', paddingHorizontal: 0 },
  update: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5, margin: 3 },
  flex: { flex: 1 },
});
