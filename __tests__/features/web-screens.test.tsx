/**
 * Web on a computer, rendered on an in-memory app database: the Home side
 * panel, the transaction details beside the list, the wide expense window
 * typed on the keyboard and the shortcuts list.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { refreshLiveQueries } from '@/db/live-query';
import { seedDatabase } from '@/db/seed';
import { TransactionDetail } from '@/features/transactions/transaction-detail';
import { TransactionForm } from '@/features/transactions/transaction-form';
import { HomeSidePanel } from '@/features/web/home-panel';
import { WebShortcuts } from '@/features/web/shortcuts';
import i18n from '@/i18n';
import { useUIStore } from '@/store/ui';

jest.mock('@/db/client', () => {
  const { createTestDb: create } = require('../../test-utils/db');
  const ctx = create();
  return { db: ctx.db, repos: ctx.repos, expoDb: {} };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => ({ remove() {} }) }));
// Swiping and fades need the native animation runtime: plain views here
jest.mock('@/components/ui/swipe-to-delete', () => ({
  SwipeToDelete: ({ children }: { children: unknown }) => children,
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const preset = { duration: () => preset };
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    FadeIn: preset,
    FadeOut: preset,
  };
});
// A wide browser window
jest.mock('@/features/web/web-frames', () => ({
  useWideWeb: () => true,
  useWebLayout: () => ({ wide: true, rail: false, twoColumns: true }),
}));
const mockPush = jest.fn();
const mockNavigate = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    navigate: (...a: unknown[]) => mockNavigate(...a),
    back: () => mockBack(),
    canGoBack: () => true,
  },
  usePathname: () => '/',
  useIsFocused: () => true,
}));

const t = i18n.t.bind(i18n);
const { db, repos } = jest.requireMock('@/db/client');

// --- Browser keyboard: a document that receives key presses --------------
const keys = new EventTarget();
const globals = globalThis as any;
let realOS: string;
beforeAll(() => {
  realOS = Platform.OS;
  Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
  globals.document = {
    addEventListener: keys.addEventListener.bind(keys),
    removeEventListener: keys.removeEventListener.bind(keys),
  };
});
afterAll(() => {
  Object.defineProperty(Platform, 'OS', { get: () => realOS, configurable: true });
  delete globals.document;
});
async function press(...names: string[]) {
  for (const key of names) {
    await act(async () => {
      keys.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
    });
  }
}

async function settle(action?: () => unknown) {
  await act(async () => {
    await action?.();
    refreshLiveQueries();
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  });
}

let cashId: string;
let food: { id: string; name: string };
const today = new Date();

beforeAll(async () => {
  await seedDatabase(db, { language: 'en', currency: 'EUR' });
  cashId = (await repos.accounts.list())[0].id;
  food = (await repos.categories.list({ type: 'expense' }))[0];
  useUIStore.setState({ period: { kind: 'month', anchor: today }, accountFilter: 'all' });
});
beforeEach(() => jest.clearAllMocks());

describe('Home side panel', () => {
  it('shows totals and the latest transactions, which open on tap', async () => {
    const tx = await repos.transactions.create({
      type: 'expense',
      amount: 4280,
      accountId: cashId,
      categoryId: food.id,
      date: today,
      note: 'Groceries',
    });
    await render(<HomeSidePanel />);
    await settle();
    expect(screen.getByText(t('web.recent'))).toBeTruthy();
    expect(screen.getByText(food.name)).toBeTruthy();
    expect(screen.getAllByText(/42[.,]80/).length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByText(food.name));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/transaction/[id]', params: { id: tx.id } });
    await fireEvent.press(screen.getByText(t('web.seeAll')));
    expect(mockNavigate).toHaveBeenCalledWith('/transactions');
  });
});

describe('transaction details beside the list', () => {
  it('asks to pick one when nothing is selected', async () => {
    await render(<TransactionDetail onClose={jest.fn()} />);
    expect(screen.getByText(t('web.selectTransaction'))).toBeTruthy();
  });

  it('shows the transaction; Enter edits, Delete removes it', async () => {
    const tx = await repos.transactions.create({
      type: 'expense',
      amount: 1800,
      accountId: cashId,
      categoryId: food.id,
      date: today,
      note: 'Bus pass',
    });
    const onClose = jest.fn();
    await render(<TransactionDetail id={tx.id} onClose={onClose} />);
    await settle();
    expect(screen.getByText('Bus pass')).toBeTruthy();
    expect(screen.getByText(food.name)).toBeTruthy();

    await press('Enter');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/transaction/[id]', params: { id: tx.id } });
    await fireEvent.press(screen.getByLabelText(t('transaction.edit')));
    expect(mockPush).toHaveBeenCalledTimes(2);

    await settle(() => press('Delete'));
    expect(onClose).toHaveBeenCalled();
    expect(await repos.transactions.getById(tx.id)).toBeFalsy();
  });
});

describe('wide expense window', () => {
  it('takes the amount from the keyboard and the category from the arrows', async () => {
    const onSubmit = jest.fn(async () => undefined);
    await render(<TransactionForm type="expense" onSubmit={onSubmit} />);
    await settle();
    // Categories are already there, beside the keypad
    expect(screen.getByText(t('web.pickCategoryBeside'))).toBeTruthy();

    await press('4', '2', '.', '8', '0', 'Backspace', '0');
    expect(screen.getByTestId('amount-display').props.children).toMatch(/42[.,]80/);
    // Enter without a category highlights the first one; Enter again saves in it
    await press('Enter');
    await press('ArrowRight', 'ArrowLeft');
    await settle(() => press('Enter'));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 4280, categoryId: food.id }),
    );
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('shortcuts list', () => {
  it('opens with "?", closes with Esc, and the keys work', async () => {
    await render(<WebShortcuts />);
    await press('?');
    expect(screen.getByText(t('web.shortcuts'))).toBeTruthy();
    expect(screen.getByText(t('web.keyNewIncome'))).toBeTruthy();
    await press('Escape');
    expect(screen.queryByText(t('web.shortcuts'))).toBeNull();

    await press('n');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/transaction/new',
      params: { type: 'expense' },
    });
  });
});
