import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors } from '@/theme';

const STYLE_ID = 'budgie-web-styles';

/** Scrollbar colors per theme: a thin thumb in the text color, no track. */
const SCROLLBAR = {
  light: { thumb: 'rgba(28, 28, 30, 0.22)', hover: 'rgba(28, 28, 30, 0.42)' },
  dark: { thumb: 'rgba(242, 242, 244, 0.22)', hover: 'rgba(242, 242, 244, 0.42)' },
} as const;

/** Things you can press (react-native-web renders Pressables with these roles). */
const PRESSABLE = '[role="button"],[role="tab"],[role="link"],[role="switch"]';

/**
 * Global CSS of the web version, following the app theme: scrollbars, hover
 * and keyboard focus, and none of the "web page" behaviors in an app
 * (text selection on buttons, tap highlight, pull to refresh).
 */
export function webStylesCss(scheme: 'light' | 'dark'): string {
  const { thumb, hover } = SCROLLBAR[scheme];
  const { primary, background } = Colors[scheme];
  return `
html, body { background: ${background}; overscroll-behavior: none; }
* { -webkit-tap-highlight-color: transparent; }
/* Buttons and rows aren't text to select; on touch screens nothing is (except fields) */
${PRESSABLE} { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
@media (pointer: coarse) {
  body { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  input, textarea { user-select: text; -webkit-user-select: text; }
}
/* With a mouse: what can be pressed lights up under the pointer */
@media (hover: hover) {
  :is(${PRESSABLE}):not([aria-disabled="true"]) { cursor: pointer; }
  :is(${PRESSABLE}):not([aria-disabled="true"]):hover { filter: brightness(${scheme === 'dark' ? 1.22 : 0.95}); }
}
/* Moving with Tab: a visible ring on the focused element */
:is(${PRESSABLE}, input, textarea):focus-visible { outline: 2px solid ${primary}; outline-offset: 2px; }
/* Chrome, Edge, Safari: thin rounded thumb, transparent border = space from the content */
::-webkit-scrollbar { width: 14px; height: 14px; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
::-webkit-scrollbar-thumb {
  background-color: ${thumb};
  border-radius: 14px;
  border: 4px solid transparent;
  background-clip: content-box;
  min-height: 40px;
}
::-webkit-scrollbar-thumb:hover { background-color: ${hover}; border-width: 3px; }
/* Firefox (no ::-webkit-scrollbar): the standard properties */
@supports not selector(::-webkit-scrollbar) {
  * { scrollbar-width: thin; scrollbar-color: ${thumb} transparent; }
  *:hover { scrollbar-color: ${hover} transparent; }
}
`;
}

/**
 * Icon-only buttons have a name for screen readers (aria-label) but no
 * visible text: show it as a tooltip when the pointer rests on them.
 */
function addTooltip(event: MouseEvent) {
  const el = (event.target as Element | null)?.closest?.(PRESSABLE);
  if (!el || el.hasAttribute('title')) return;
  const label = el.getAttribute('aria-label');
  // Icon fonts draw with private-use characters: they aren't visible text
  const text = (el as HTMLElement).innerText?.replace(/[\uE000-\uF8FF\u{F0000}-\u{10FFFD}]/gu, '');
  if (label && !text?.trim()) el.setAttribute('title', label);
}

/** Injects the global web CSS and keeps it and the status bar color in sync with the theme. */
export function WebStyles() {
  const scheme = useColorScheme();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = webStylesCss(scheme);
    // Browser/status bar in the app background color, of the theme chosen in the app
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.removeAttribute('media');
      meta.setAttribute('content', Colors[scheme].background);
    });
  }, [scheme]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.addEventListener('mouseover', addTooltip);
    return () => document.removeEventListener('mouseover', addTooltip);
  }, []);
  return null;
}
