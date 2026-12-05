import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { Text } from '@/components/ui/text';
import { Radius, Spacing } from '@/theme';

import { useWideWeb } from './web-frames';

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

// --- Install ---------------------------------------------------------------

type InstallPromptEvent = Event & { prompt: () => Promise<void> };

// The browser offers installation once, early: keep the event for later
let deferredPrompt: InstallPromptEvent | null = null;
const installListeners = new Set<() => void>();
if (isWeb) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    installListeners.forEach((l) => l());
  });
}

/** Opened from the icon on the home screen / as an installed app. */
export function isStandalone(): boolean {
  if (!isWeb) return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Installation of the web app: `canPrompt` when the browser has its own
 * install dialog (Chrome, Edge, Android); otherwise (Safari on iPhone)
 * instructions are needed.
 */
export function useInstall() {
  const [canPrompt, setCanPrompt] = useState(() => deferredPrompt !== null);
  useEffect(() => {
    const update = () => setCanPrompt(deferredPrompt !== null);
    installListeners.add(update);
    return () => {
      installListeners.delete(update);
    };
  }, []);
  const prompt = async () => {
    const event = deferredPrompt;
    deferredPrompt = null;
    setCanPrompt(false);
    await event?.prompt();
  };
  return { installed: isStandalone(), canPrompt, prompt };
}

// --- Updates ---------------------------------------------------------------

/** An update found this soon after the page loaded is applied without asking. */
const AUTO_UPDATE_MS = 20_000;
/** How often an open app looks for a new version. */
const CHECK_EVERY_MS = 30 * 60_000;

/** Activates a waiting service worker; the page reloads once it takes over. */
function activate(worker: ServiceWorker) {
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
    once: true,
  });
  worker.postMessage('SKIP_WAITING');
}

/**
 * A new version has been downloaded by the service worker and is waiting:
 * `apply` activates it and reloads the page.
 */
export function useServiceWorkerUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!isWeb || !('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;
    const check = () => {
      const worker = registration?.waiting;
      // Waiting with a page already controlled = an update (not the first install)
      if (!worker || !navigator.serviceWorker.controller) return;
      // Found while the app is still starting: nothing to lose, switch right away
      if (performance.now() < AUTO_UPDATE_MS) activate(worker);
      else setWaiting(worker);
    };
    const watch = (worker: ServiceWorker | null | undefined) =>
      worker?.addEventListener('statechange', () => worker.state === 'installed' && check());
    const onFound = () => watch(registration?.installing);
    // Look for new versions when the app comes back to the foreground, and
    // now and then while it stays open (an installed app may never reload)
    const lookForUpdates = () => document.visibilityState === 'visible' && registration?.update();
    const poll = setInterval(lookForUpdates, CHECK_EVERY_MS);

    navigator.serviceWorker.getRegistration().then((reg) => {
      registration = reg;
      if (!reg) return;
      check();
      // Already downloading (found before this ran): wait for it too
      watch(reg.installing);
      reg.addEventListener('updatefound', onFound);
    });
    document.addEventListener('visibilitychange', lookForUpdates);
    return () => {
      clearInterval(poll);
      registration?.removeEventListener('updatefound', onFound);
      document.removeEventListener('visibilitychange', lookForUpdates);
    };
  }, []);

  const apply = useCallback(() => {
    if (waiting) activate(waiting);
  }, [waiting]);

  return { available: waiting !== null, apply };
}

/** The waiting update, shared with the sidebar (which shows it on wide screens). */
export const useUpdateStore = create<{
  available: boolean;
  dismissed: boolean;
  apply: () => void;
  dismiss: () => void;
}>((set) => ({
  available: false,
  dismissed: false,
  apply: () => {},
  dismiss: () => set({ dismissed: true }),
}));

/**
 * "New version available · Update" (web only): at the top on narrow screens,
 * where it covers neither the actions nor the tab bar; on wide ones the
 * sidebar shows it instead.
 */
export function UpdateBanner() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const wide = useWideWeb();
  const { available, apply } = useServiceWorkerUpdate();
  const dismissed = useUpdateStore((s) => s.dismissed);
  const dismiss = useUpdateStore((s) => s.dismiss);
  useEffect(() => {
    useUpdateStore.setState({ available, apply });
  }, [available, apply]);
  if (!available || dismissed || wide) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: insets.top + Spacing.two, left: Spacing.three, right: Spacing.three },
      ]}>
      <View style={styles.banner} accessibilityRole="alert">
        <MaterialCommunityIcons name="update" size={20} color="#FFFFFF" />
        <Text style={styles.text} numberOfLines={2}>
          {t('web.updateAvailable')}
        </Text>
        <Pressable onPress={apply} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.action}>{t('web.update')}</Text>
        </Pressable>
        <Pressable
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel={t('web.later')}
          hitSlop={8}>
          <MaterialCommunityIcons name="close" size={18} color="#C7C7CC" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', zIndex: 10 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius + 4,
    backgroundColor: '#1C1C1E',
    boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
  },
  text: { flex: 1, color: '#FFFFFF' },
  action: { color: '#8FA2F0', fontWeight: '700' },
});
