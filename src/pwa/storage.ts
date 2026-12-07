/**
 * Storage persistence and quota reporting.
 *
 * Requesting persistent storage is best-effort: browsers may deny it or not
 * support it. Denial never blocks local use, but the UI must be honest that the
 * browser may evict data under storage pressure.
 */

export interface StorageSnapshot {
  supported: boolean;
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
}

export interface StorageManagerLike {
  persisted?(): Promise<boolean>;
  persist?(): Promise<boolean>;
  estimate?(): Promise<{ usage?: number; quota?: number }>;
}

export const UNKNOWN_STORAGE: StorageSnapshot = {
  supported: false,
  persisted: null,
  usageBytes: null,
  quotaBytes: null,
};

function defaultManager(): StorageManagerLike | null {
  if (typeof navigator === 'undefined' || !navigator.storage) return null;
  return navigator.storage as StorageManagerLike;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export async function readStorageSnapshot(
  manager: StorageManagerLike | null = defaultManager(),
): Promise<StorageSnapshot> {
  if (!manager) return { ...UNKNOWN_STORAGE };

  const supported =
    typeof manager.persisted === 'function' ||
    typeof manager.persist === 'function' ||
    typeof manager.estimate === 'function';

  let persisted: boolean | null = null;
  if (typeof manager.persisted === 'function') {
    try {
      persisted = await manager.persisted();
    } catch {
      persisted = null;
    }
  }

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  if (typeof manager.estimate === 'function') {
    try {
      const estimate = await manager.estimate();
      usageBytes = numberOrNull(estimate.usage);
      quotaBytes = numberOrNull(estimate.quota);
    } catch {
      usageBytes = null;
      quotaBytes = null;
    }
  }

  return { supported, persisted, usageBytes, quotaBytes };
}

/**
 * Ask the browser to make this origin's storage persistent, then re-read the
 * resulting status. A denied request is reported as `persisted: false`.
 */
export async function requestPersistentStorage(
  manager: StorageManagerLike | null = defaultManager(),
): Promise<StorageSnapshot> {
  if (!manager) return { ...UNKNOWN_STORAGE };

  if (typeof manager.persist === 'function') {
    try {
      await manager.persist();
    } catch {
      /* Fall through to the readback below. */
    }
  }

  return readStorageSnapshot(manager);
}
