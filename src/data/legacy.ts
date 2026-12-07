/**
 * One-time cleanup of the disposable M0 demo task store.
 *
 * The demo tasks were scaffold data, never NSS domain records. Removing the key
 * keeps localStorage limited to non-sensitive UI preferences such as theme.
 */

export const LEGACY_TASKS_STORAGE_KEY = 'nss:tasks';

export interface RemovableStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export function removeLegacyTaskStorage(
  storage: RemovableStorage | null,
): boolean {
  if (!storage) return false;
  try {
    if (storage.getItem(LEGACY_TASKS_STORAGE_KEY) === null) return false;
    storage.removeItem(LEGACY_TASKS_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
