import { describe, expect, it, vi } from 'vitest';
import {
  readStorageSnapshot,
  requestPersistentStorage,
  type StorageManagerLike,
} from '../src/pwa/storage';

describe('storage status', () => {
  it('reports unsupported when the Storage API is absent', async () => {
    await expect(readStorageSnapshot(null)).resolves.toEqual({
      supported: false,
      persisted: null,
      usageBytes: null,
      quotaBytes: null,
    });
  });

  it('reads persistence and quota information', async () => {
    const manager: StorageManagerLike = {
      persisted: async () => true,
      estimate: async () => ({ usage: 4096, quota: 1024 * 1024 }),
    };

    await expect(readStorageSnapshot(manager)).resolves.toEqual({
      supported: true,
      persisted: true,
      usageBytes: 4096,
      quotaBytes: 1024 * 1024,
    });
  });

  it('requests persistence and reports denial honestly', async () => {
    const persist = vi.fn(async () => false);
    const manager: StorageManagerLike = {
      persist,
      persisted: async () => false,
      estimate: async () => ({ usage: 10, quota: 100 }),
    };

    const snapshot = await requestPersistentStorage(manager);

    expect(persist).toHaveBeenCalledTimes(1);
    expect(snapshot.persisted).toBe(false);
    expect(snapshot.usageBytes).toBe(10);
  });

  it('survives browsers whose storage methods throw', async () => {
    const manager: StorageManagerLike = {
      persisted: async () => {
        throw new Error('blocked');
      },
      persist: async () => {
        throw new Error('blocked');
      },
      estimate: async () => {
        throw new Error('blocked');
      },
    };

    await expect(readStorageSnapshot(manager)).resolves.toEqual({
      supported: true,
      persisted: null,
      usageBytes: null,
      quotaBytes: null,
    });
    await expect(requestPersistentStorage(manager)).resolves.toMatchObject({
      supported: true,
      persisted: null,
    });
  });
});
