import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { db } from '@/db/client';
import { onTablesChanged, refreshLiveQueries } from '@/db/live-query';
import { syncOutbox } from '@/db/schema';
import { useSyncStore, type SyncProblem } from '@/store/sync';
import { SyncHttpError, SyncNetworkError } from '@/sync/client';
import { ClockDriftError } from '@/sync/hlc';
import { getConfig, lastSyncAt, syncNow } from '@/sync/sync';
import { SYNCED_TABLES } from '@/sync/tables';

/** Quiet time after a local edit before sending it. */
const DEBOUNCE_MS = 3000;
/** Retry after a network error. */
const RETRY_MS = 60_000;
/** While the app is open: fetch other devices' edits this often. */
const POLL_MS = 120_000;

export function deviceLabel(): string {
  if (Platform.OS === 'ios') return 'iPhone';
  if (Platform.OS === 'android') return 'Android';
  const standalone =
    typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
  return standalone ? 'Web app' : 'Browser';
}

function problemOf(error: unknown): SyncProblem | undefined {
  if (error instanceof ClockDriftError) return 'clock';
  if (!(error instanceof SyncHttpError)) return 'other';
  if (error.code === 'vault-not-found') return 'code-changed';
  if (error.code === 'device-disconnected') return 'disconnected';
  if (error.code === 'unauthorized') return 'unauthorized';
  if (error.code === 'rate-limited' || error.status >= 500) return undefined; // temporary
  return 'other';
}

/**
 * Keeps the devices in sync in the background: at launch, when the app
 * returns to the foreground, a few seconds after each edit, every couple of
 * minutes while open, and when asked (useSyncStore.request). Renders nothing.
 */
export function SyncManager() {
  const requested = useSyncStore((s) => s.requested);

  useEffect(() => {
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const store = useSyncStore.getState();

    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      clearTimeout(timer);
      running = true;
      try {
        if (!(await getConfig(db))) {
          store.set({ status: 'off', problem: undefined });
          return;
        }
        store.set({ status: 'syncing' });
        const result = await syncNow(db, { deviceName: deviceLabel() });
        if (result && result.received > 0) refreshLiveQueries();
        store.set({ status: 'idle', problem: undefined, lastSyncAt: await lastSyncAt(db) });
      } catch (error) {
        if (error instanceof SyncNetworkError) {
          store.set({ status: 'offline', problem: undefined });
          if (!stopped) timer = setTimeout(run, RETRY_MS);
        } else {
          const problem = problemOf(error);
          if (problem) console.warn('Sync failed', error);
          store.set({ status: problem ? 'error' : 'offline', problem });
          if (!problem && !stopped) timer = setTimeout(run, RETRY_MS);
        }
      } finally {
        running = false;
        if (again && !stopped) {
          again = false;
          void run();
        }
      }
    };

    void run();
    const poll = setInterval(() => {
      if (AppState.currentState === 'active' && useSyncStore.getState().status !== 'off')
        void run();
    }, POLL_MS);
    const appState = AppState.addEventListener('change', (s) => s === 'active' && void run());
    // A local edit: send it once things are quiet (changes applied from other
    // devices notify too, but record nothing in the outbox)
    const unsubscribe = onTablesChanged(Object.keys(SYNCED_TABLES), () => {
      if (useSyncStore.getState().status === 'off') return;
      void (async () => {
        const row = await db.select({ seq: syncOutbox.seq }).from(syncOutbox).limit(1).get();
        if (!row || stopped) return;
        clearTimeout(timer);
        timer = setTimeout(run, DEBOUNCE_MS);
      })();
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(poll);
      appState.remove();
      unsubscribe();
    };
  }, [requested]);

  return null;
}
