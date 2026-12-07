import { describe, expect, it, vi } from 'vitest';
import {
  applyTheme,
  isThemeMode,
  loadThemeMode,
  resolveTheme,
  saveThemeMode,
  THEME_STORAGE_KEY,
  type ThemeStorage,
} from '../src/lib/theme';

function createStorage(initial?: string): ThemeStorage & {
  values: Map<string, string>;
} {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(THEME_STORAGE_KEY, initial);
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

function fakeRoot() {
  return {
    dataset: {} as DOMStringMap,
    style: {} as CSSStyleDeclaration,
  } as unknown as HTMLElement;
}

describe('theme helpers', () => {
  it('validates theme modes', () => {
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('sepia')).toBe(false);
    expect(isThemeMode(undefined)).toBe(false);
  });

  it('resolves system, light and dark modes', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('loads system when nothing valid is stored', () => {
    expect(loadThemeMode(createStorage())).toBe('system');
    expect(loadThemeMode(createStorage('sepia'))).toBe('system');
    expect(loadThemeMode(createStorage('dark'))).toBe('dark');
  });

  it('persists explicit choices and clears the system choice', () => {
    const storage = createStorage();
    saveThemeMode('dark', storage);
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe('dark');

    saveThemeMode('system', storage);
    expect(storage.values.has(THEME_STORAGE_KEY)).toBe(false);
  });

  it('writes the resolved scheme and color-scheme to the root', () => {
    const root = fakeRoot();
    const resolved = applyTheme('dark', {
      root,
      systemPrefersDark: false,
    });

    expect(resolved).toBe('dark');
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
  });

  it('does not throw when storage is blocked', () => {
    const blocked: ThemeStorage = {
      getItem: vi.fn(() => {
        throw new Error('blocked');
      }),
      setItem: vi.fn(() => {
        throw new Error('blocked');
      }),
      removeItem: vi.fn(() => {
        throw new Error('blocked');
      }),
    };

    expect(loadThemeMode(blocked)).toBe('system');
    expect(() => saveThemeMode('dark', blocked)).not.toThrow();
  });
});
