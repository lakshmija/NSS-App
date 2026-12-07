/**
 * Theme preference + M3 colour-scheme resolution.
 *
 * The OS preference is honoured until the user makes an explicit choice. The
 * choice is saved to localStorage only; it never leaves the device. Domain
 * records live in IndexedDB.
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'nss:theme';
export const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#FEF7FF',
  dark: '#141218',
};

export type ThemeStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>;

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function resolveTheme(
  mode: ThemeMode,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function loadThemeMode(storage?: ThemeStorage | null): ThemeMode {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return isThemeMode(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemeMode(
  mode: ThemeMode,
  storage?: ThemeStorage | null,
): void {
  try {
    if (mode === 'system') {
      storage?.removeItem(THEME_STORAGE_KEY);
    } else {
      storage?.setItem(THEME_STORAGE_KEY, mode);
    }
  } catch {
    /* Storage may be blocked; the in-memory choice still applies. */
  }
}

function getSystemPrefersDark(): boolean {
  return typeof window !== 'undefined'
    ? window.matchMedia(DARK_SCHEME_QUERY).matches
    : false;
}

function applyThemeColor(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const content = THEME_COLORS[resolved];
  for (const meta of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )) {
    meta.content = content;
  }
}

/**
 * Apply a theme mode to the document. Returns the resolved scheme.
 */
export function applyTheme(
  mode: ThemeMode,
  options: {
    root?: HTMLElement;
    systemPrefersDark?: boolean;
  } = {},
): ResolvedTheme {
  const root =
    options.root ??
    (typeof document !== 'undefined' ? document.documentElement : undefined);
  const systemPrefersDark =
    options.systemPrefersDark ?? getSystemPrefersDark();
  const resolved = resolveTheme(mode, systemPrefersDark);

  if (root) {
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
  }
  applyThemeColor(resolved);

  return resolved;
}

/**
 * Watch the OS colour scheme. Returns a cleanup function.
 */
export function watchSystemTheme(callback: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => {};
  }
  const query = window.matchMedia(DARK_SCHEME_QUERY);
  const listener = () => callback();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}
