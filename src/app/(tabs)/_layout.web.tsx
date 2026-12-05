import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { forwardRef, type ComponentProps, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { appVersion } from '@/features/about/changelog';
import { Kbd } from '@/features/web/kbd';
import { SidebarSync, SidebarUpdate } from '@/features/web/sidebar-footer';
import { useWebLayout } from '@/features/web/web-frames';
import { useTheme } from '@/hooks/use-theme';
import { useUIStore } from '@/store/ui';
import { Radius, Spacing } from '@/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Maximum width of the content next to the sidebar. */
const CONTENT_MAX_WIDTH = 1200;

const TABS: {
  name: string;
  href: '/' | '/transactions' | '/stats' | '/settings';
  icon: IconName;
  label: string;
}[] = [
  { name: 'index', href: '/', icon: 'chart-donut', label: 'tabs.home' },
  {
    name: 'transactions',
    href: '/transactions',
    icon: 'receipt-text-outline',
    label: 'tabs.transactions',
  },
  { name: 'stats', href: '/stats', icon: 'chart-bar', label: 'tabs.stats' },
];
const SETTINGS_TAB = {
  name: 'settings',
  href: '/settings',
  icon: 'cog-outline',
  label: 'tabs.settings',
} as const;

/**
 * Tabs on the web: a bottom bar like the app on narrow screens, a sidebar on
 * wide ones (the native layout uses the system tab bar instead).
 */
export default function WebTabLayout() {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // From 768 px the tabs become a sidebar (icons only up to 1100 px)
  const { wide, rail } = useWebLayout();
  // While editing the Stats layout the bar makes room for the "Done" button
  const editingLayout = useUIStore((s) => s.editingLayout);

  const list = (
    <TabList
      style={
        wide
          ? [
              styles.sidebar,
              rail && styles.rail,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]
          : [
              styles.bottomBar,
              {
                backgroundColor: theme.background,
                borderColor: theme.border,
                paddingBottom: insets.bottom + Spacing.one,
              },
              editingLayout && styles.hidden,
            ]
      }>
      {wide && <Brand compact={rail} />}
      {wide && <NewExpenseButton compact={rail} />}
      {TABS.map((tab) => (
        <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
          <TabButton icon={tab.icon} label={t(tab.label)} wide={wide} compact={rail} />
        </TabTrigger>
      ))}
      {/* Debts are a page of their own, not a tab: on the sidebar they're one click away */}
      {wide && (
        <TabButton
          icon="hand-coin-outline"
          label={t('debts.title')}
          wide
          compact={rail}
          onPress={() => router.push('/debts')}
        />
      )}
      {wide && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
      <TabTrigger name={SETTINGS_TAB.name} href={SETTINGS_TAB.href} asChild>
        <TabButton
          icon={SETTINGS_TAB.icon}
          label={t(SETTINGS_TAB.label)}
          wide={wide}
          compact={rail}
        />
      </TabTrigger>
      {wide && (
        <View style={styles.footer}>
          <SidebarSync compact={rail} />
          <SidebarUpdate compact={rail} />
          {!rail && (
            <Text variant="caption" color="textSecondary" style={styles.version}>
              Budgie {appVersion().version} · web
            </Text>
          )}
        </View>
      )}
    </TabList>
  );

  return (
    <Tabs
      style={[
        styles.root,
        { flexDirection: wide ? 'row' : 'column', backgroundColor: theme.background },
      ]}>
      {wide && list}
      <View style={[styles.content, wide && styles.contentWide]}>
        <TabSlot style={[styles.slot, wide && { maxWidth: CONTENT_MAX_WIDTH }]} />
      </View>
      {!wide && list}
    </Tabs>
  );
}

function Brand({ compact }: { compact: boolean }) {
  return (
    <View style={[styles.brand, compact && styles.centered]}>
      <Image source={require('@/../assets/images/icon.png')} style={styles.logo} />
      {!compact && <Text style={styles.brandName}>Budgie</Text>}
    </View>
  );
}

/** Always at hand on a computer: a new expense (also with the N key). */
function NewExpenseButton({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/transaction/new', params: { type: 'expense' } })}
      accessibilityRole="button"
      accessibilityLabel={t('web.newExpense')}
      style={[styles.newButton, compact && styles.centered, { backgroundColor: theme.expense }]}>
      <MaterialCommunityIcons name="plus" size={20} color={theme.background} />
      {!compact && (
        <>
          <Text style={[styles.newLabel, { color: theme.background }]} numberOfLines={1}>
            {t('web.newExpense')}
          </Text>
          <Kbd color={theme.background}>N</Kbd>
        </>
      )}
    </Pressable>
  );
}

type TabButtonProps = Partial<TabTriggerSlotProps> & {
  icon: IconName;
  label: string;
  wide: boolean;
  /** Narrow sidebar: icon only, the name as a tooltip. */
  compact?: boolean;
};

const TabButton = forwardRef<ComponentRef<typeof View>, TabButtonProps>(function TabButton(
  { icon, label, wide, compact, isFocused, ...props },
  ref,
) {
  const theme = useTheme();
  const color = isFocused ? theme.text : theme.textSecondary;
  return (
    <Pressable
      ref={ref}
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      // `hovered` exists on the web only (react-native-web), not in the shared types
      style={(state) => [
        wide ? styles.sideItem : styles.barItem,
        compact && styles.centered,
        wide &&
          (isFocused || (state as { hovered?: boolean }).hovered || state.pressed) && {
            backgroundColor: isFocused ? theme.background : theme.backgroundSelected,
          },
      ]}>
      <View
        style={[
          !wide && styles.barIcon,
          !wide && isFocused && { backgroundColor: theme.backgroundSelected },
        ]}>
        <MaterialCommunityIcons name={icon} size={wide ? 20 : 22} color={color} />
      </View>
      {!compact && (
        <Text
          numberOfLines={1}
          style={[
            wide ? styles.sideLabel : styles.barLabel,
            { color },
            isFocused && styles.focused,
          ]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  contentWide: { alignItems: 'center' },
  slot: { flex: 1, width: '100%' },
  hidden: { display: 'none' },
  bottomBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.one,
  },
  barItem: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: Spacing.one },
  barIcon: { paddingHorizontal: Spacing.three + 2, paddingVertical: 3, borderRadius: 16 },
  barLabel: { fontSize: 11 },
  sidebar: {
    width: 220,
    flexDirection: 'column',
    borderRightWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    marginBottom: Spacing.three,
  },
  logo: { width: 32, height: 32, borderRadius: 8 },
  brandName: { fontSize: 20, fontWeight: '800' },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius,
  },
  sideLabel: { fontSize: 15 },
  focused: { fontWeight: '700' },
  rail: { width: 72, paddingHorizontal: Spacing.two },
  centered: { justifyContent: 'center', paddingHorizontal: 0 },
  newButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius,
    marginBottom: Spacing.two,
  },
  newLabel: { flex: 1, fontWeight: '700' },
  separator: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.two },
  footer: { marginTop: 'auto', gap: Spacing.two },
  version: { paddingHorizontal: Spacing.two },
});
