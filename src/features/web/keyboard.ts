import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import type { KeypadKey } from '@/lib/expression';

/** Typing in a field: the keys belong to it, not to the shortcuts. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Computer keyboard → keypad key (digits, comma or dot, operators, Backspace). */
export function keypadKeyFor(key: string, withOperators: boolean): KeypadKey | undefined {
  if (/^[0-9]$/.test(key)) return key as KeypadKey;
  if (key === ',' || key === '.') return ',';
  if (key === 'Backspace') return 'backspace';
  if (!withOperators) return undefined;
  if (key === '+') return '+';
  if (key === '-') return '−';
  if (key === '*' || key === 'x' || key === 'X') return '×';
  if (key === '/') return '÷';
  return undefined;
}

/**
 * Web: the amount can be typed on the computer keyboard; Enter confirms.
 * Not while typing in a text field (the note). Handlers can change every
 * render: the latest ones are used.
 */
export function usePhysicalKeypad(
  onKey: (key: KeypadKey) => void,
  onEnter: (() => void) | undefined,
  { operators = true, enabled = true }: { operators?: boolean; enabled?: boolean } = {},
) {
  const handlers = useRef({ onKey, onEnter });
  useEffect(() => {
    handlers.current = { onKey, onEnter };
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !enabled) return;
    const listener = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === 'Enter') {
        // Enter on a focused button presses that button
        if ((e.target as Element | null)?.closest?.('[role="button"],[role="link"]')) return;
        if (!handlers.current.onEnter) return;
        e.preventDefault();
        handlers.current.onEnter();
        return;
      }
      const key = keypadKeyFor(e.key, operators);
      if (!key) return;
      e.preventDefault();
      handlers.current.onKey(key);
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [operators, enabled]);
}
