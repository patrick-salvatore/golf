import { createSignal } from 'solid-js';

export type ClubhouseTheme = 'dark' | 'light';

const STORAGE_KEY = 'clubhouse_theme';

function readInitialTheme(): ClubhouseTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

const [themeSignal, setThemeSignal] = createSignal<ClubhouseTheme>(readInitialTheme());

function applyThemeToDom(next: ClubhouseTheme) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', next);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', next === 'light' ? '#F4EFE2' : '#08140E');
  }
}

// Apply immediately on module load
applyThemeToDom(themeSignal());

export const theme = themeSignal;
export const isLightTheme = () => themeSignal() === 'light';

export function setTheme(next: ClubhouseTheme) {
  setThemeSignal(next);
  applyThemeToDom(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore
  }
}

export function toggleTheme() {
  setTheme(themeSignal() === 'dark' ? 'light' : 'dark');
}
