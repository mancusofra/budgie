import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { useAccounts, useAccountScope } from '@/features/accounts/hooks';
import { useTheme } from '@/hooks/use-theme';
import { SyncBadge } from '@/features/sync/sync-badge';
import { useWideWeb } from '@/features/web/web-frames';
import { useUIStore } from '@/store/ui';
import { Spacing } from '@/theme';

/**
 * Account filter ("All accounts ▾") and transfer button. `children` go in
 * between (wide web: the period picker, so everything fits in one row).
 */
export function AccountBar({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const accounts = useAccounts();
  const accountFilter = useUIStore((s) => s.accountFilter);
  const current = accounts.find((a) => a.id === accountFilter);
  const { partial, currency } = useAccountScope();
  // On a wide web screen the sync state is in the sidebar
  const wideWeb = useWideWeb();
  // With accounts in different currencies "all" includes only those in the main currency
  const label =
    current?.name ?? (partial ? `${t('accounts.all')} · ${currency}` : t('accounts.all'));

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.push('/account/select')}
        accessibilityRole="button"
        accessibilityLabel={`${t('accounts.select')}: ${label}`}>
        <Surface interactive style={styles.pill}>
          <MaterialCommunityIcons
            name={current ? 'wallet-outline' : 'wallet-bifold-outline'}
            size={18}
            color={theme.textSecondary}
          />
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
          <MaterialCommunityIcons name="chevron-down" size={18} color={theme.textSecondary} />
        </Surface>
      </Pressable>
      {children && <View style={styles.middle}>{children}</View>}
      <View style={styles.trailing}>
        {!wideWeb && <SyncBadge />}
        <Pressable
          onPress={() => router.push('/transfer/new')}
          accessibilityRole="button"
          accessibilityLabel={t('transfer.new')}
          hitSlop={8}>
          <Surface interactive style={styles.round}>
            <MaterialCommunityIcons name="swap-horizontal" size={22} color={theme.text} />
          </Surface>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  middle: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
    maxWidth: 260,
  },
  label: { fontWeight: '600', flexShrink: 1 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
