/**
 * Web on a computer: keyboard shortcuts, typing amounts on the keyboard,
 * the sidebar sync state and the global CSS.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';
import { SidebarSync, SidebarUpdate } from '@/features/web/sidebar-footer';
import { useUpdateStore } from '@/features/web/pwa';
import { isTyping, keypadKeyFor } from '@/features/web/keyboard';
import { shortcutAction } from '@/features/web/shortcuts';
import { webStylesCss } from '@/features/web/web-styles';
import { useSyncStore } from '@/store/sync';
import { useUIStore } from '@/store/ui';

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
}));

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  // Layout animation presets: chainable, no effect in tests
  const preset = { duration: () => preset };
  return {
    __esModule: true,
    default: { View },
    FadeIn: preset,
    FadeInDown: preset,
    FadeOut: preset,
    SlideInDown: preset,
    SlideInRight: preset,
    SlideOutDown: preset,
    SlideOutRight: preset,
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  useSyncStore.setState({ status: 'off', pending: 0, lastSyncAt: null, requested: 0 });
  useUIStore.setState({ period: { kind: 'month', anchor: new Date(2026, 11, 5) } });
});

describe('shortcuts', () => {
  it('open new expense, income and transfer from a tab screen', () => {
    shortcutAction('n', '/')!();
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/transaction/new',
      params: { type: 'expense' },
    });
    shortcutAction('E', '/stats')!();
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/transaction/new',
      params: { type: 'income' },
    });
    shortcutAction('t', '/settings')!();
    expect(mockPush).toHaveBeenLastCalledWith('/transfer/new');
  });

  it('do nothing while a window or page is open, except Esc that closes it', () => {
    expect(shortcutAction('n', '/transaction/new')).toBeUndefined();
    expect(shortcutAction('1', '/categories')).toBeUndefined();
    shortcutAction('Escape', '/transaction/new')!();
    expect(mockBack).toHaveBeenCalled();
    // On a tab or on the welcome screens Esc is left alone
    expect(shortcutAction('Escape', '/')).toBeUndefined();
    expect(shortcutAction('Escape', '/onboarding')).toBeUndefined();
  });

  it('move through periods with the arrows, not with "all time" or in Settings', () => {
    shortcutAction('ArrowLeft', '/')!();
    expect(useUIStore.getState().period.anchor.getMonth()).toBe(10);
    expect(shortcutAction('ArrowRight', '/settings')).toBeUndefined();
    useUIStore.setState({ period: { kind: 'all', anchor: new Date() } });
    expect(shortcutAction('ArrowRight', '/')).toBeUndefined();
  });

  it('switch section with the numbers, debts being a page', () => {
    shortcutAction('2', '/')!();
    expect(mockNavigate).toHaveBeenLastCalledWith('/transactions');
    shortcutAction('4', '/')!();
    expect(mockPush).toHaveBeenLastCalledWith('/debts');
    // Already there
    expect(shortcutAction('1', '/')).toBeUndefined();
    expect(shortcutAction('9', '/')).toBeUndefined();
  });

  it('"/" opens the search, S syncs only when sync is on', () => {
    shortcutAction('/', '/')!();
    expect(mockNavigate).toHaveBeenLastCalledWith('/transactions');
    expect(useUIStore.getState().searchRequest).toBeGreaterThan(0);

    expect(shortcutAction('s', '/')).toBeUndefined();
    useSyncStore.setState({ status: 'idle' });
    shortcutAction('s', '/')!();
    expect(useSyncStore.getState().requested).toBe(1);
  });
});

describe('typing amounts on the keyboard', () => {
  it('maps digits, separators and operators to keypad keys', () => {
    expect(keypadKeyFor('7', true)).toBe('7');
    expect(keypadKeyFor('.', true)).toBe(',');
    expect(keypadKeyFor(',', true)).toBe(',');
    expect(keypadKeyFor('Backspace', true)).toBe('backspace');
    expect(keypadKeyFor('-', true)).toBe('−');
    expect(keypadKeyFor('*', true)).toBe('×');
    expect(keypadKeyFor('/', true)).toBe('÷');
    expect(keypadKeyFor('+', false)).toBeUndefined();
    expect(keypadKeyFor('a', true)).toBeUndefined();
  });

  it('leaves the keys to text fields', () => {
    expect(isTyping({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget)).toBe(
      false,
    );
    expect(isTyping(null)).toBe(false);
  });
});

describe('sidebar footer', () => {
  it('shows nothing with sync off, the state and a sync tap when on', async () => {
    const { rerender } = await render(<SidebarSync compact={false} />);
    expect(screen.queryByRole('button')).toBeNull();

    await act(() => useSyncStore.setState({ status: 'idle', lastSyncAt: null }));
    await rerender(<SidebarSync compact={false} />);
    await fireEvent.press(screen.getByRole('button'));
    expect(useSyncStore.getState().requested).toBe(1);

    // Offline: the tap explains on the Sync screen
    await act(() => useSyncStore.setState({ status: 'offline', pending: 3 }));
    await rerender(<SidebarSync compact={false} />);
    expect(screen.getByText(/3/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(mockPush).toHaveBeenLastCalledWith('/sync');
  });

  it('offers a waiting update until it is dismissed', async () => {
    const apply = jest.fn();
    useUpdateStore.setState({ available: true, dismissed: false, apply });
    const { rerender } = await render(<SidebarUpdate compact={false} />);
    await fireEvent.press(screen.getByLabelText(/Aggiorna|Update/));
    expect(apply).toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(/Più tardi|Later/));
    await rerender(<SidebarUpdate compact={false} />);
    expect(screen.queryByLabelText(/Aggiorna|Update/)).toBeNull();
  });
});

describe('global CSS', () => {
  it('turns off web page behaviors and shows the keyboard focus', () => {
    const css = webStylesCss('dark');
    expect(css).toContain('overscroll-behavior: none');
    expect(css).toContain('-webkit-tap-highlight-color: transparent');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('#0E0E10');
  });
});
