import { describe, expect, it } from 'vitest';
import {
  LEGACY_TASKS_STORAGE_KEY,
  removeLegacyTaskStorage,
  type RemovableStorage,
} from '../src/data/legacy';

function storageWith(
  initial: Record<string, string>,
): RemovableStorage & { values: Map<string, string> } {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

describe('legacy localStorage cleanup', () => {
  it('removes the disposable demo task key', () => {
    const storage = storageWith({
      [LEGACY_TASKS_STORAGE_KEY]: '[]',
      'nss:theme': 'dark',
    });

    expect(removeLegacyTaskStorage(storage)).toBe(true);
    expect(storage.values.has(LEGACY_TASKS_STORAGE_KEY)).toBe(false);
    expect(storage.values.get('nss:theme')).toBe('dark');
  });

  it('does nothing when the demo key is absent or storage is blocked', () => {
    expect(removeLegacyTaskStorage(storageWith({}))).toBe(false);
    expect(removeLegacyTaskStorage(null)).toBe(false);

    const blocked: RemovableStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(removeLegacyTaskStorage(blocked)).toBe(false);
  });
});
