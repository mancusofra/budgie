import { format } from 'date-fns';
import { Directory, File, Paths } from 'expo-file-system';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';

import { createBackup } from '@/db/backup';
import { db } from '@/db/client';
import { refreshLiveQueries } from '@/db/live-query';
import { downloadFile } from '@/features/web/files';
import { useSyncStore } from '@/store/sync';
import { SyncHttpError, SyncNetworkError } from '@/sync/client';
import { ClockDriftError } from '@/sync/hlc';

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs sync work one at a time: the background rounds and what the user
 * starts from the Sync screen never overlap.
 */
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

/** A user action on the sync (create, join, change code…): refreshes data and status afterwards. */
export async function syncAction<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await exclusive(work);
  } finally {
    refreshLiveQueries();
    useSyncStore.getState().request();
  }
}

/** What to tell the user about a failed sync operation. */
export function syncErrorMessage(t: TFunction, error: unknown): string {
  if (error instanceof SyncNetworkError) return t('sync.errorUnreachable');
  if (error instanceof ClockDriftError) return t('sync.clockError');
  if (error instanceof SyncHttpError) {
    if (error.code === 'vault-not-found' || error.code === 'unauthorized') {
      return t('sync.errorNotFound');
    }
    if (error.code === 'vault-limit') return t('sync.errorVaultLimit');
    if (error.code === 'device-disconnected') return t('sync.disconnectedMessage');
    if (error.code === 'invalid-code') return t('sync.invalidPairing');
  }
  return t('sync.errorGeneric', {
    message: error instanceof Error ? error.message : String(error),
  });
}

/** "just now", "5 minutes ago", "2 days ago". */
export function timeAgo(t: TFunction, ms: number, now = Date.now()): string {
  const minutes = Math.floor((now - ms) / 60_000);
  if (minutes < 1) return t('sync.justNow');
  if (minutes < 60) return t('sync.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('sync.hoursAgo', { count: hours });
  return t('sync.daysAgo', { count: Math.floor(hours / 24) });
}

/**
 * Saves a full backup before this device's data is replaced by the vault's:
 * in the app's documents (Budgie folder in Files on iOS), downloaded on the web.
 */
export async function backupBeforeReplacing() {
  const backup = JSON.stringify(await createBackup(db));
  const name = `budgie-before-sync-${format(new Date(), 'yyyy-MM-dd-HHmm')}.json`;
  if (Platform.OS === 'web') {
    downloadFile(name, backup, 'application/json');
    return;
  }
  const dir = new Directory(Paths.document, 'backups');
  if (!dir.exists) dir.create();
  const file = new File(dir, name);
  if (file.exists) file.delete();
  file.create();
  file.write(backup);
}
