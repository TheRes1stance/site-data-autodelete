/**
 * Copyright (c) 2017-2022 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */
/* istanbul ignore file: DOM-only theme switching for the extension pages */

export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_PREFERENCES: ThemePreference[] = ['system', 'light', 'dark'];

// Remembered per extension origin so the next page opens in the right theme
// before the store has loaded (avoids a light/dark flash).
const STORAGE_KEY = 'cad-theme';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let current: ThemePreference = 'system';

const toPreference = (value: unknown): ThemePreference =>
  value === 'light' || value === 'dark' ? value : 'system';

export const applyTheme = (value: unknown): void => {
  current = toPreference(value);
  const resolved =
    current === 'system' ? (darkQuery.matches ? 'dark' : 'light') : current;
  if (document.documentElement.getAttribute('data-bs-theme') !== resolved) {
    document.documentElement.setAttribute('data-bs-theme', resolved);
  }
  try {
    localStorage.setItem(STORAGE_KEY, current);
  } catch {
    // Storage can be unavailable; the theme still applies for this page.
  }
};

/** Call before rendering: applies the last used theme and follows the OS. */
export const initTheme = (): void => {
  let saved: string | null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  applyTheme(saved);
  darkQuery.addEventListener('change', () => {
    if (current === 'system') applyTheme('system');
  });
};

/** The theme after `value` in the System → Light → Dark cycle. */
export const nextTheme = (value: unknown): ThemePreference =>
  THEME_PREFERENCES[
    (THEME_PREFERENCES.indexOf(toPreference(value)) + 1) %
      THEME_PREFERENCES.length
  ];

/** Locale key of a theme's display name. */
export const themeLabelKey = (value: unknown): string => {
  const theme = toPreference(value);
  return `theme${theme[0].toUpperCase()}${theme.slice(1)}Text`;
};
