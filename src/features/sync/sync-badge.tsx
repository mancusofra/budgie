import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';

import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/hooks/use-theme';
import { useSyncStore } from '@/store/sync';
import { Spacing } from '@/theme';

/**
 * Home: a small cloud next to the account selector, only when the sync needs
 * attention (changes waiting offline, or an error). Nothing when all is well.
 */
export function SyncBadge() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { status, pending } = useSyncStore();
  if (status !== 'offline' && status !== 'error') return null;
  const error = status === 'error';
  const label = error ? t('sync.statusError') : t('sync.statusOffline', { count: pending });

  return (
    <Pressable
      onPress={() => router.push('/sync')}
      accessibilityRole="button"
      accessibilityLabel={t('sync.badge', { status: label })}
      hitSlop={8}>
      <Surface interactive style={styles.badge}>
        <MaterialCommunityIcons
          name={error ? 'cloud-alert-outline' : 'cloud-upload-outline'}
          size={18}
          color={error ? theme.expense : theme.warning}
        />
        {!error && pending > 0 && <Text style={styles.count}>{pending}</Text>}
      </Surface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    height: 40,
    minWidth: 40,
    paddingHorizontal: Spacing.two + 2,
    borderRadius: 20,
    justifyContent: 'center',
  },
  count: { fontWeight: '600', fontSize: 14 },
});
