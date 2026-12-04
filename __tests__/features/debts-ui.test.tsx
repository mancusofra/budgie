/**
 * "Crediti e debiti" screens, the Home line and the Home sync button,
 * rendered on an in-memory app database.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import DebtEditScreen from '@/app/debts/edit';
import DebtsScreen from '@/app/debts/index';
import PersonDebtsScreen from '@/app/debts/person';
import RepayScreen from '@/app/debts/repay';
import { refreshLiveQueries } from '@/db/live-query';
import { seedDatabase } from '@/db/seed';
import { DebtsChip } from '@/features/debts/debts-chip';
import { SyncBadge } from '@/features/sync/sync-badge';
import i18n from '@/i18n';
import { useSyncStore } from '@/store/sync';

jest.mock('@/db/client', () => {
  const { createTestDb: create } = require('../../test-utils/db');
  const ctx = create();
  return { db: ctx.db, repos: ctx.repos, expoDb: {} };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => ({ remove() {} }) }));
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: () => mockBack(),
  },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));

const t = i18n.t.bind(i18n);
const { db, repos } = jest.requireMock('@/db/client');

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

async function typeAmount(digits: string) {
  for (const d of digits) await fireEvent.press(screen.getByLabelText(d));
}

beforeAll(async () => {
  await seedDatabase(db, { language: 'en', currency: 'EUR' });
});
beforeEach(() => {
  mockPush.mockClear();
  mockBack.mockClear();
  mockParams = {};
  answer = undefined;
});

describe('debts screens', () => {
  it('starts empty, and the Home line is hidden', async () => {
    await render(<DebtsScreen />);
    await settle();
    expect(screen.getByText(t('debts.emptyOwed'))).toBeTruthy();
    await settle(() => fireEvent.press(screen.getByText(t('debts.oweTab'))));
    expect(screen.getByText(t('debts.emptyOwe'))).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(t('debts.add')));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/debts/edit',
      params: { direction: 'owe' },
    });

    const { toJSON } = await render(<DebtsChip />);
    await settle();
    expect(toJSON()).toBeNull();
  });

  it('adds an item: a name is needed, then the amount', async () => {
    mockParams = { direction: 'owed' };
    await render(<DebtEditScreen />);
    await settle();
    await settle(() => fireEvent.press(screen.getByText(t('common.save'))));
    expect(screen.getByText(t('debts.nameRequired'))).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(t('debts.person')), 'Marco');
    await settle(() => fireEvent.press(screen.getByText(t('common.save'))));
    expect(screen.getByText(t('transaction.invalidAmount'))).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(t('csv.amount')));
    await typeAmount('50');
    await fireEvent.press(screen.getByLabelText(t('stats.done')));
    await settle(() => fireEvent.press(screen.getByText(t('common.save'))));
    expect(mockBack).toHaveBeenCalled();
    expect(await repos.debts.all()).toMatchObject([
      { direction: 'owed', person: 'Marco', amount: 5000 },
    ]);
  });

  it('suggests names already used and adds to the same person', async () => {
    mockParams = { direction: 'owed' };
    await render(<DebtEditScreen />);
    await settle();
    await fireEvent.changeText(screen.getByLabelText(t('debts.person')), 'ma');
    await settle(() => fireEvent.press(screen.getByText('Marco')));
    await typeAmount('20');
    await fireEvent.press(screen.getByLabelText(t('stats.done')));
    await settle(() => fireEvent.press(screen.getByText(t('common.save'))));
    expect((await repos.debts.listOpen('owed')).length).toBe(2);
  });

  it('lists people with their total, and the Home line shows it', async () => {
    await render(<DebtsScreen />);
    await settle();
    expect(screen.getByText('Marco')).toBeTruthy();
    expect(screen.getAllByText('€70.00').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByText('Marco'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/debts/person',
      params: { direction: 'owed', person: 'Marco' },
    });

    await render(<DebtsChip />);
    await settle();
    const line = t('debts.homeOwed', { amount: '€70.00' });
    expect(screen.getByText(line)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(`${t('debts.title')}: ${line}`));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/debts', params: { tab: 'owed' } });
  });

  it('records a partial repayment, then settles everything', async () => {
    mockParams = { direction: 'owed', person: 'Marco' };
    await render(<RepayScreen />);
    await settle();
    await typeAmount('60');
    await settle(() => fireEvent.press(screen.getByLabelText(t('common.save'))));
    expect(mockBack).toHaveBeenCalled();
    const open = await repos.debts.listOpen('owed');
    expect(open.map((d: { amount: number; repaid: number }) => d.amount - d.repaid)).toEqual([
      1000,
    ]);

    await render(<PersonDebtsScreen />);
    await settle();
    expect(screen.getByText(t('debts.repaidPartOwed'))).toBeTruthy();
    answer = t('debts.repaidAllOwed');
    await settle(() => fireEvent.press(screen.getByText(t('debts.repaidAllOwed'))));
    expect(await repos.debts.listOpen('owed')).toEqual([]);

    // Closed items: shown on request, and they can be reopened or deleted
    await render(<DebtsScreen />);
    await settle();
    await settle(() => fireEvent.press(screen.getByText(t('debts.closed', { count: 2 }))));
    expect(screen.getAllByText(/Marco/).length).toBe(2);
  });

  it('reopens and deletes an item', async () => {
    const [first] = await repos.debts.all();
    mockParams = { id: first.id };
    await render(<DebtEditScreen />);
    await settle();
    await settle(() => fireEvent.press(screen.getByText(t('debts.reopen'))));
    expect((await repos.debts.getById(first.id)).settledAt).toBeNull();

    await render(<DebtEditScreen />);
    await settle();
    answer = t('common.delete');
    await settle(() => fireEvent.press(screen.getByText(t('debts.delete'))));
    expect(await repos.debts.getById(first.id)).toBeUndefined();
  });
});

describe('Home sync button', () => {
  it('is hidden with sync off', async () => {
    await act(async () => useSyncStore.getState().set({ status: 'off' }));
    const { toJSON } = await render(<SyncBadge />);
    expect(toJSON()).toBeNull();
  });

  it('syncs on tap and opens the Sync screen on long press', async () => {
    await act(async () => useSyncStore.getState().set({ status: 'idle', pending: 0 }));
    await render(<SyncBadge />);
    const before = useSyncStore.getState().requested;
    await fireEvent.press(screen.getByLabelText(t('sync.syncButton')));
    expect(useSyncStore.getState().requested).toBe(before + 1);
    await fireEvent(screen.getByLabelText(t('sync.syncButton')), 'longPress');
    expect(mockPush).toHaveBeenCalledWith('/sync');

    await act(async () => useSyncStore.getState().set({ status: 'syncing' }));
    expect(screen.getByLabelText(t('sync.syncButton'))).toBeTruthy();
  });

  it('offline: shows what is waiting and opens the Sync screen', async () => {
    await act(async () => useSyncStore.getState().set({ status: 'offline', pending: 3 }));
    await render(<SyncBadge />);
    expect(screen.getByText('3')).toBeTruthy();
    const before = useSyncStore.getState().requested;
    await fireEvent.press(
      screen.getByLabelText(t('sync.badge', { status: t('sync.statusOffline', { count: 3 }) })),
    );
    expect(mockPush).toHaveBeenCalledWith('/sync');
    expect(useSyncStore.getState().requested).toBe(before);
    await act(async () => useSyncStore.getState().set({ status: 'off', pending: 0 }));
  });
});
