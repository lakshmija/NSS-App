import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type NssDatabase } from '../src/data/db';
import {
  createSettingsRepository,
  InvalidStoredSettingsError,
} from '../src/data/settings-repository';
import {
  createDefaultUnitProfile,
  UNIT_PROFILE_ID,
  type UnitProfile,
} from '../src/domain/settings';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

function makeDatabase(): NssDatabase {
  const name = `nss-settings-${crypto.randomUUID()}`;
  databaseNames.push(name);
  const db = createDatabase(name);
  openDatabases.push(db);
  return db;
}

afterEach(async () => {
  for (const db of openDatabases.splice(0)) {
    db.close();
  }
  for (const name of databaseNames.splice(0)) {
    await Dexie.delete(name);
  }
});

const input = {
  schoolName: '  Government Higher Secondary School  ',
  nssUnitNumber: '  Unit 42 ',
  programmeOfficerName: ' A. Officer ',
  reportHeaderNote: ' NSS Annual Report ',
};

describe('settings repository', () => {
  it('saves a trimmed profile and loads it back', async () => {
    const db = makeDatabase();
    const repository = createSettingsRepository(
      db,
      () => '2026-12-07T10:00:00.000Z',
    );

    const saved = await repository.save(input);

    expect(saved).toEqual({
      id: UNIT_PROFILE_ID,
      schoolName: 'Government Higher Secondary School',
      nssUnitNumber: 'Unit 42',
      programmeOfficerName: 'A. Officer',
      reportHeaderNote: 'NSS Annual Report',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    await expect(repository.load()).resolves.toEqual(saved);
  });

  it('returns defaults when no profile has been saved', async () => {
    const db = makeDatabase();
    const repository = createSettingsRepository(
      db,
      () => '2026-12-07T10:00:00.000Z',
    );

    const loaded = await repository.load();

    expect(loaded).toEqual(
      createDefaultUnitProfile('2026-12-07T10:00:00.000Z'),
    );
    expect(loaded.schoolName).toBe('');
  });

  it('preserves createdAt and updates updatedAt on later saves', async () => {
    const db = makeDatabase();
    const timestamps = [
      '2026-12-07T10:00:00.000Z',
      '2026-12-08T11:30:00.000Z',
    ];
    const repository = createSettingsRepository(
      db,
      () => timestamps.shift() ?? 'fallback',
    );

    const first = await repository.save(input);
    const second = await repository.save({
      ...input,
      schoolName: 'Updated School',
    });

    expect(first.createdAt).toBe('2026-12-07T10:00:00.000Z');
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.updatedAt).toBe('2026-12-08T11:30:00.000Z');
    expect(second.schoolName).toBe('Updated School');
  });

  it('rejects unreadable stored data instead of silently using it', async () => {
    const db = makeDatabase();
    const repository = createSettingsRepository(db);

    await db.table('settings').put({
      id: UNIT_PROFILE_ID,
      schoolName: 42,
      nssUnitNumber: null,
      programmeOfficerName: 'A. Officer',
      reportHeaderNote: '',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });

    await expect(repository.load()).rejects.toBeInstanceOf(
      InvalidStoredSettingsError,
    );
  });

  it('propagates a failed write so the UI cannot report success', async () => {
    const db = makeDatabase();
    const repository = createSettingsRepository(db);
    vi.spyOn(db.settings, 'put').mockRejectedValue(
      new Error('QuotaExceededError'),
    );

    await expect(repository.save(input)).rejects.toThrow('QuotaExceededError');
  });
});

describe('Dexie schema migration', () => {
  it('keeps v1 fixture data when upgrading to the current schema', async () => {
    const name = `nss-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);

    const fixture: UnitProfile = {
      id: UNIT_PROFILE_ID,
      schoolName: 'Legacy School',
      nssUnitNumber: 'Legacy Unit',
      programmeOfficerName: 'Legacy Officer',
      reportHeaderNote: 'Legacy note',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const legacy = new Dexie(name);
    legacy.version(1).stores({ settings: 'id' });
    await legacy.open();
    await legacy.table('settings').put(fixture);
    legacy.close();

    const db = createDatabase(name);
    openDatabases.push(db);
    const repository = createSettingsRepository(db);

    expect(db.verno).toBe(7);
    await expect(repository.load()).resolves.toEqual(fixture);
    await expect(db.meta.get('schemaVersion')).resolves.toMatchObject({
      key: 'schemaVersion',
      value: '7',
    });
    await expect(db.academicYears.count()).resolves.toBe(0);
  });
});
