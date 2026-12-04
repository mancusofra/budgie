import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live-query';
import { syncState } from '@/db/schema';
import { authenticate } from '@/features/settings/app-lock';
import { useSettings } from '@/features/settings/hooks';

/** Server and code of this device (live); null while loading, url undefined when sync is off. */
export function useSyncConfig() {
  const { data, updatedAt } = useLiveQuery(db.select().from(syncState));
  if (!updatedAt) return null;
  const get = (key: string) => data.find((r) => r.key === key)?.value;
  const url = get('serverUrl');
  const code = get('syncCode');
  return url && code ? { url, code } : { url: undefined, code: undefined };
}

/**
 * Showing the code or changing it: biometric confirmation first when the
 * app lock is on (the code opens all the data). Resolves true to go on.
 */
export function useConfirmIdentity() {
  const { t } = useTranslation();
  const settings = useSettings();
  return async () => {
    if (Platform.OS === 'web' || settings.appLock !== true) return true;
    return (await authenticate(t('lock.prompt'), t('common.cancel'))) === 'ok';
  };
}

/** The server's host name, for the footer ("my-server.workers.dev"). */
export function serverHost(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
}
