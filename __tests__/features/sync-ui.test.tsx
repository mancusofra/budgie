/**
 * Sync screens: rendered on an in-memory app database, talking to the real
 * server code (server/src) on SQLite through a fake fetch.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import DevicesScreen from '@/app/sync/devices';
import SyncScreen from '@/app/sync/index';
import JoinScreen from '@/app/sync/join';
import PairScreen from '@/app/sync/pair';
import { db } from '@/db/client';
import { refreshLiveQueries } from '@/db/live-query';
import { seedDatabase } from '@/db/seed';
import { exclusive, syncErrorMessage, timeAgo } from '@/features/sync/actions';
import { serverHost } from '@/features/sync/hooks';
import { SyncBadge } from '@/features/sync/sync-badge';
import { deviceLabel } from '@/features/sync/sync-manager';
import i18n from '@/i18n';
import { useSyncStore } from '@/store/sync';
import { SyncHttpError, SyncNetworkError } from '@/sync/client';
import { ClockDriftError } from '@/sync/hlc';
import { createVault, getConfig, pairingText } from '@/sync/sync';

import { handle } from '../../server/src/api';
import { createD1 } from '../../test-utils/d1-sqlite';
import { createTestDb } from '../../test-utils/db';

jest.mock('@/db/client', () => {
  const { createTestDb: create } = require('../../test-utils/db');
  const ctx = create();
  return { db: ctx.db, repos: ctx.repos, expoDb: {} };
});
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => ({ remove() {} }) }));
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: () => mockBack(),
  },
  Stack: { Screen: () => null },
}));
const mockSetString = jest.fn();
jest.mock('expo-clipboard', () => ({
  setStringAsync: (text: string) => mockSetString(text),
  getStringAsync: async () => '',
}));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false, canAskAgain: true }, jest.fn()],
}));

const t = i18n.t.bind(i18n);
const SERVER = 'https://sync.example';
let d1: ReturnType<typeof createD1>;
let clock = 1_900_000_000_000;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  clock += 1000;
  return handle(new Request(String(input), init), { DB: d1 }, clock);
}) as typeof fetch;

/** Alerts answer themselves: the button with this text is pressed. */
let answer: string | undefined;
jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons?: AlertButton[]) => {
  buttons?.find((b) => b.text === answer)?.onPress?.();
});

async function settle(action?: () => unknown) {
  await act(async () => {
    await action?.();
    refreshLiveQueries();
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  });
}

beforeAll(async () => {
  d1 = createD1();
  await seedDatabase(db, { language: 'en', currency: 'EUR' });
});
afterAll(() => d1.close());
beforeEach(() => {
  mockPush.mockClear();
  mockBack.mockClear();
  answer = undefined;
});

describe('sync screens', () => {
  it('creates a vault from the server address and opens the QR', async () => {
    await render(<SyncScreen />);
    await settle();
    expect(screen.getByText(t('sync.intro'))).toBeTruthy();
    // No address: nothing happens but a message
    await settle(() => fireEvent.press(screen.getByText(t('sync.create'))));
    expect(await getConfig(db)).toBeNull();

    await fireEvent.changeText(screen.getByLabelText(t('sync.server')), 'sync.example');
    await settle(() => fireEvent.press(screen.getByText(t('sync.create'))));
    expect(await getConfig(db)).toMatchObject({ url: SERVER });
    expect(mockPush).toHaveBeenCalledWith('/sync/pair');
  });

  it('shows the pairing QR and copies the text', async () => {
    const config = (await getConfig(db))!;
    await render(<PairScreen />);
    await settle();
    const text = pairingText(config.url, config.code);
    expect(screen.getByText(text)).toBeTruthy();
    await settle(() => fireEvent.press(screen.getByText(t('sync.copy'))));
    expect(mockSetString).toHaveBeenCalledWith(text);
    expect(screen.getByText(t('sync.copied'))).toBeTruthy();
  });

  it('shows the status and the connected devices', async () => {
    useSyncStore.getState().set({ status: 'idle', lastSyncAt: Date.now(), pending: 0 });
    await render(<SyncScreen />);
    await settle();
    expect(screen.getByText(t('sync.statusIdle', { when: t('sync.justNow') }))).toBeTruthy();
    expect(screen.getByText(t('sync.serverFooter', { host: 'sync.example' }))).toBeTruthy();
    const before = useSyncStore.getState().requested;
    await fireEvent.press(screen.getByText(t('sync.syncNow')));
    expect(useSyncStore.getState().requested).toBe(before + 1);
    await settle(() => fireEvent.press(screen.getByText(t('sync.pair'))));
    expect(mockPush).toHaveBeenCalledWith('/sync/pair');

    await act(async () => useSyncStore.getState().set({ status: 'offline', pending: 2 }));
    expect(screen.getByText(t('sync.statusOffline', { count: 2 }))).toBeTruthy();
    expect(screen.getByText(t('sync.offlineHint'))).toBeTruthy();
    await act(async () => useSyncStore.getState().set({ status: 'error', problem: 'clock' }));
    expect(screen.getByText(t('sync.clockError'))).toBeTruthy();
    await act(async () => useSyncStore.getState().set({ status: 'idle', problem: undefined }));

    await render(<DevicesScreen />);
    await settle();
    expect(screen.getByText(deviceLabel())).toBeTruthy();
  });

  it('shows the Home badge only when something needs attention', async () => {
    await act(async () => useSyncStore.getState().set({ status: 'idle', pending: 0 }));
    const { toJSON } = await render(<SyncBadge />);
    expect(toJSON()).toBeNull();
    await act(async () => useSyncStore.getState().set({ status: 'offline', pending: 3 }));
    expect(screen.getByText('3')).toBeTruthy();
    await fireEvent.press(
      screen.getByLabelText(t('sync.badge', { status: t('sync.statusOffline', { count: 3 }) })),
    );
    expect(mockPush).toHaveBeenCalledWith('/sync');
    await act(async () => useSyncStore.getState().set({ status: 'idle', pending: 0 }));
  });

  it('a replaced vault offers to reconnect or to work offline', async () => {
    await act(async () =>
      useSyncStore.getState().set({ status: 'error', problem: 'code-changed' }),
    );
    await render(<SyncScreen />);
    await settle();
    expect(screen.getByText(t('sync.codeChangedTitle'))).toBeTruthy();
    await settle(() => fireEvent.press(screen.getByText(t('sync.workOffline'))));
    expect(await getConfig(db)).toBeNull();
    await act(async () => useSyncStore.getState().set({ status: 'off', problem: undefined }));
  });

  it('joins a vault from the pasted text: straight away, or asking how', async () => {
    // Another device with its own vault
    const other = createTestDb();
    await seedDatabase(other.db, { language: 'en', currency: 'EUR' });
    const code = await createVault(other.db, SERVER);
    const text = pairingText(SERVER, code);

    // Defaults only here: no question
    await render(<JoinScreen />);
    await fireEvent.press(screen.getByText(t('sync.pasteInstead')));
    await fireEvent.changeText(screen.getByLabelText(t('sync.pasteLabel')), 'not a pairing text');
    await settle(() => fireEvent.press(screen.getByText(t('sync.connect'))));
    expect(await getConfig(db)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText(t('sync.pasteLabel')), text);
    await settle(() => fireEvent.press(screen.getByText(t('sync.connect'))));
    expect(await getConfig(db)).toMatchObject({ code });
    expect(mockBack).toHaveBeenCalled();

    // Disconnect from the screen, add data, join again: now it asks
    answer = t('sync.disconnect');
    await render(<SyncScreen />);
    await settle();
    await settle(() => fireEvent.press(screen.getByText(t('sync.disconnect'))));
    expect(await getConfig(db)).toBeNull();
    const { repos } = jest.requireMock('@/db/client');
    await repos.transactions.create({
      type: 'expense',
      amount: 500,
      accountId: 'acc:cash',
      categoryId: 'cat:food',
      date: new Date(),
    });
    mockBack.mockClear();
    await render(<JoinScreen />);
    await fireEvent.press(screen.getByText(t('sync.pasteInstead')));
    await fireEvent.changeText(screen.getByLabelText(t('sync.pasteLabel')), text);
    await settle(() => fireEvent.press(screen.getByText(t('sync.connect'))));
    expect(screen.getByText(t('sync.hasDataTitle'))).toBeTruthy();
    expect(screen.getByText(t('sync.hasDataCount', { count: 1 }))).toBeTruthy();
    await fireEvent.press(screen.getByText(t('sync.modeLocal')));
    await fireEvent.press(screen.getByText(t('sync.modeMerge')));
    await settle(() => fireEvent.press(screen.getByText(t('sync.continue'))));
    expect(await getConfig(db)).toMatchObject({ code });
    expect(mockBack).toHaveBeenCalled();
    other.close();
  });
});

describe('sync helpers', () => {
  it('say how long ago, in plain words', () => {
    const now = 10 * 24 * 3_600_000;
    expect(timeAgo(t, now - 10_000, now)).toBe(t('sync.justNow'));
    expect(timeAgo(t, now - 5 * 60_000, now)).toBe(t('sync.minutesAgo', { count: 5 }));
    expect(timeAgo(t, now - 3 * 3_600_000, now)).toBe(t('sync.hoursAgo', { count: 3 }));
    expect(timeAgo(t, now - 2 * 24 * 3_600_000, now)).toBe(t('sync.daysAgo', { count: 2 }));
  });

  it('explain errors to the user', () => {
    expect(syncErrorMessage(t, new SyncNetworkError('x'))).toBe(t('sync.errorUnreachable'));
    expect(syncErrorMessage(t, new ClockDriftError('x'))).toBe(t('sync.clockError'));
    expect(syncErrorMessage(t, new SyncHttpError(404, 'vault-not-found'))).toBe(
      t('sync.errorNotFound'),
    );
    expect(syncErrorMessage(t, new SyncHttpError(403, 'vault-limit'))).toBe(
      t('sync.errorVaultLimit'),
    );
    expect(syncErrorMessage(t, new SyncHttpError(403, 'device-disconnected'))).toBe(
      t('sync.disconnectedMessage'),
    );
    expect(syncErrorMessage(t, new SyncHttpError(400, 'invalid-code'))).toBe(
      t('sync.invalidPairing'),
    );
    expect(syncErrorMessage(t, new Error('boom'))).toBe(
      t('sync.errorGeneric', { message: 'boom' }),
    );
  });

  it('run sync work one at a time', async () => {
    const order: string[] = [];
    const slow = exclusive(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push('slow');
    });
    const failing = exclusive(async () => {
      throw new Error('nope');
    });
    const fast = exclusive(async () => order.push('fast'));
    await Promise.all([slow, failing.catch(() => order.push('failed')), fast]);
    expect(order).toEqual(['slow', 'failed', 'fast']);
  });

  it('show the server by its host name', () => {
    expect(serverHost('https://my-server.workers.dev/')).toBe('my-server.workers.dev');
    expect(serverHost('http://localhost:8787/x')).toBe('localhost:8787');
  });
});
