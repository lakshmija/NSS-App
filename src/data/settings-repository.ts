/**
 * Typed repository for the unit profile.
 *
 * UI code never touches Dexie tables directly. A write resolves only after the
 * IndexedDB transaction commits, so callers can safely report success.
 */
import {
  createDefaultUnitProfile,
  UNIT_PROFILE_ID,
  type UnitProfile,
  type UnitProfileInput,
} from '../domain/settings';
import type { NssDatabase } from './db';
import { unitProfileInputSchema, unitProfileSchema } from './schemas';

export interface SettingsRepository {
  load(): Promise<UnitProfile>;
  save(input: UnitProfileInput, timestamp?: string): Promise<UnitProfile>;
  clear(): Promise<void>;
}

export class InvalidStoredSettingsError extends Error {
  constructor() {
    super('Stored unit profile is invalid.');
    this.name = 'InvalidStoredSettingsError';
  }
}

export function createSettingsRepository(
  db: NssDatabase,
  now: () => string = () => new Date().toISOString(),
): SettingsRepository {
  return {
    async load(): Promise<UnitProfile> {
      const raw: unknown = await db.settings.get(UNIT_PROFILE_ID);
      if (raw === undefined) return createDefaultUnitProfile(now());

      const parsed = unitProfileSchema.safeParse(raw);
      if (!parsed.success) throw new InvalidStoredSettingsError();
      return parsed.data;
    },

    async save(input: UnitProfileInput, timestamp = now()): Promise<UnitProfile> {
      const validated = unitProfileInputSchema.parse(input);
      const existing = await db.settings.get(UNIT_PROFILE_ID);
      const profile: UnitProfile = {
        id: UNIT_PROFILE_ID,
        ...validated,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };

      // Dexie resolves after the write transaction commits. A rejection is
      // surfaced to the caller; no optimistic success state is shown.
      await db.settings.put(profile);
      return profile;
    },

    async clear(): Promise<void> {
      await db.settings.delete(UNIT_PROFILE_ID);
    },
  };
}
