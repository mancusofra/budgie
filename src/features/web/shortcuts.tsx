import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { useTheme } from '@/hooks/use-theme';
import { useSyncStore } from '@/store/sync';
import { useUIStore } from '@/store/ui';
import { AnimationMs, Radius, Spacing } from '@/theme';

import { isTyping } from './keyboard';
import { Kbd } from './kbd';

/** The tab screens: the only places where the app-wide shortcuts work. */
const TAB_PATHS = ['/', '/transactions', '/stats', '/settings'];
/** Number keys → sections, in sidebar order. */
const SECTIONS = ['/', '/transactions', '/stats', '/debts', '/settings'] as const;
/** Screens with a period to move through with the arrows. */
const PERIOD_PATHS = ['/', '/transactions', '/stats'];

/** What each shortcut does, for the "?" list. */
export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['N'], label: 'web.keyNewExpense' },
  { keys: ['E'], label: 'web.keyNewIncome' },
  { keys: ['T'], label: 'web.keyTransfer' },
  { keys: ['/'], label: 'web.keySearch' },
  { keys: ['←', '→'], label: 'web.keyPeriod' },
  { keys: ['1', '5'], label: 'web.keySections' },
  { keys: ['S'], label: 'web.keySync' },
  { keys: ['Esc'], label: 'web.keyClose' },
  { keys: ['?'], label: 'web.keyHelp' },
];

/** The action of a key on a given screen, or undefined (the key is left alone). */
export function shortcutAction(key: string, pathname: string): (() => void) | undefined {
  // Esc closes the window or page on top (not the welcome screens)
  if (key === 'Escape') {
    if (TAB_PATHS.includes(pathname) || pathname.startsWith('/onboarding')) return undefined;
    return () => router.canGoBack() && router.back();
  }
  if (!TAB_PATHS.includes(pathname)) return undefined;
  const ui = useUIStore.getState();
  const sync = useSyncStore.getState();
  switch (key) {
    case 'n':
    case 'N':
      return () => router.push({ pathname: '/transaction/new', params: { type: 'expense' } });
    case 'e':
    case 'E':
      return () => router.push({ pathname: '/transaction/new', params: { type: 'income' } });
    case 't':
    case 'T':
      return () => router.push('/transfer/new');
    case '/':
      return () => {
        if (pathname !== '/transactions') router.navigate('/transactions');
        ui.requestSearch();
      };
    case 'ArrowLeft':
    case 'ArrowRight':
      if (!PERIOD_PATHS.includes(pathname) || ui.period.kind === 'all') return undefined;
      return () => ui.shiftPeriod(key === 'ArrowLeft' ? -1 : 1);
    case 's':
    case 'S':
      if (sync.status === 'off') return undefined;
      return sync.request;
    default: {
      const section = SECTIONS[Number(key) - 1];
      if (!section || section === pathname) return undefined;
      return () => (section === '/debts' ? router.push(section) : router.navigate(section));
    }
  }
}

/**
 * Keyboard shortcuts of the web version (computer): N new expense, E income,
 * T transfer, / search, arrows period, 1–5 sections, S sync, Esc close,
 * ? the list. Never while typing in a field.
 */
export function WebShortcuts() {
  const pathname = usePathname();
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && help) {
        setHelp(false);
        return;
      }
      if (e.key !== 'Escape' && isTyping(e.target)) return;
      if (e.key === '?' && TAB_PATHS.includes(pathname)) {
        setHelp((h) => !h);
        e.preventDefault();
        return;
      }
      const action = shortcutAction(e.key, pathname);
      if (!action) return;
      e.preventDefault();
      setHelp(false);
      action();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pathname, help]);

  return help ? <ShortcutsHelp onClose={() => setHelp(false)} /> : null;
}

function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Animated.View
      entering={FadeIn.duration(AnimationMs)}
      exiting={FadeOut.duration(AnimationMs)}
      style={styles.overlay}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('transaction.close')}
      />
      <View
        accessibilityRole="summary"
        style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <View style={styles.header}>
          <Text variant="subtitle" style={styles.flex}>
            {t('web.shortcuts')}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('transaction.close')}
            hitSlop={8}>
            <MaterialCommunityIcons name="close" size={20} color={theme.textSecondary} />
          </Pressable>
        </View>
        {SHORTCUTS.map((s) => (
          <View key={s.label} style={styles.row}>
            <View style={styles.keys}>
              {s.keys.map((k, i) => (
                <View key={k} style={styles.keyPair}>
                  {i > 0 && (
                    <Text variant="caption" color="textSecondary">
                      {s.keys[0] === '1' ? '–' : ' '}
                    </Text>
                  )}
                  <Kbd>{k}</Kbd>
                </View>
              ))}
            </View>
            <Text style={styles.flex}>{t(s.label)}</Text>
          </View>
        ))}
        <Text variant="caption" color="textSecondary">
          {t('web.shortcutsNote')}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
    padding: Spacing.four,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: Radius + 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.four,
    gap: Spacing.three,
    boxShadow: '0 12px 40px rgba(0,0,0,0.25)',
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  keys: { flexDirection: 'row', alignItems: 'center', width: 64 },
  keyPair: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  flex: { flex: 1 },
});
