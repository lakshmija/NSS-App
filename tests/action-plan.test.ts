import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type NssDatabase } from '../src/data/db';
import {
  ActionPlanRepositoryError,
  createActionPlanRepository,
  type ActionPlanRepository,
} from '../src/data/action-plan-repository';
import {
  ACTIVITY_TYPE_LABELS,
  emptyTypeTargets,
  type ActionPlan,
  type ActivityDefinition,
} from '../src/domain/action-plan';
import { buildPlanProgress } from '../src/domain/plan-progress';
import {
  formatMinutesAsHourInput,
  formatMinutesAsHours,
  parseHoursInput,
} from '../src/shared/duration';
import { createDefaultUnitProfile, UNIT_PROFILE_ID } from '../src/domain/settings';
import { createSettingsRepository } from '../src/data/settings-repository';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

function makeDatabase(): NssDatabase {
  const name = `nss-plan-${crypto.randomUUID()}`;
  databaseNames.push(name);
  const db = createDatabase(name);
  openDatabases.push(db);
  return db;
}

function makeRepository(db: NssDatabase): ActionPlanRepository {
  let counter = 0;
  return createActionPlanRepository(db, {
    now: () => `2026-12-07T10:00:0${counter % 10}.000Z`,
    newId: () => `id-${++counter}`,
  });
}

afterEach(async () => {
  for (const db of openDatabases.splice(0)) {
    db.close();
  }
  for (const name of databaseNames.splice(0)) {
    await Dexie.delete(name);
  }
});

const yearInput = {
  label: '2026-27',
  startDate: '2026-06-01',
  endDate: '2027-05-31',
  copyFromYearId: null,
};

describe('duration and date helpers', () => {
  it('converts decimal hours to whole minutes and back for display', () => {
    expect(parseHoursInput('1.5')).toBe(90);
    expect(parseHoursInput('0.25')).toBe(15);
    expect(parseHoursInput(' 12 ')).toBe(720);
    expect(parseHoursInput('')).toBeNull();
    expect(parseHoursInput('-1')).toBeNull();
    expect(parseHoursInput('1.234')).toBeNull();
    expect(parseHoursInput('abc')).toBeNull();

    expect(formatMinutesAsHours(90)).toBe('1.5 h');
    expect(formatMinutesAsHours(0)).toBe('0 h');
    expect(formatMinutesAsHourInput(90)).toBe('1.5');
  });

  it('does not accumulate floating-point hours', () => {
    const total = [90, 15, 45].reduce((sum, minutes) => sum + minutes, 0);
    expect(total).toBe(150);
    expect(formatMinutesAsHours(total)).toBe('2.5 h');
  });
});

describe('plan progress', () => {
  const plan: ActionPlan = {
    id: 'plan-1',
    academicYearId: 'year-1',
    copiedFromPlanId: null,
    typeTargets: {
      orientation: 120,
      community_service: 180,
      campus_activities: 60,
    },
    notes: '',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };

  const definitions: ActivityDefinition[] = [
    {
      id: 'def-1',
      actionPlanId: 'plan-1',
      source: 'prescribed',
      prescribedKey: 'community-outreach',
      activityType: 'community_service',
      name: 'Community Outreach',
      description: '',
      targetMinutes: 120,
      sortOrder: 1,
      locked: true,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    },
    {
      id: 'def-2',
      actionPlanId: 'plan-1',
      source: 'custom',
      prescribedKey: null,
      activityType: 'campus_activities',
      name: 'Custom Campus Drive',
      description: '',
      targetMinutes: 60,
      sortOrder: 2,
      locked: false,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    },
  ];

  it('counts parent and child contributions without deduplication', () => {
    const progress = buildPlanProgress(plan, definitions, [
      { activityType: 'community_service', minutes: 120 },
      {
        activityType: 'community_service',
        definitionId: 'def-1',
        minutes: 60,
      },
      {
        activityType: 'campus_activities',
        definitionId: 'def-2',
        minutes: 90,
      },
    ]);

    expect(progress.typeCompleted.community_service).toBe(180);
    expect(progress.typeCompleted.campus_activities).toBe(90);
    expect(progress.typeProgress.community_service).toEqual({
      targetMinutes: 180,
      completedMinutes: 180,
      remainingMinutes: 0,
      overTargetMinutes: 0,
    });
    expect(progress.typeProgress.campus_activities).toEqual({
      targetMinutes: 60,
      completedMinutes: 90,
      remainingMinutes: 0,
      overTargetMinutes: 30,
    });

    const prescribed = progress.definitionProgress.find(
      (item) => item.definition.id === 'def-1',
    );
    expect(prescribed?.progress).toMatchObject({
      targetMinutes: 120,
      completedMinutes: 60,
      remainingMinutes: 60,
    });
  });

  it('labels every activity type', () => {
    expect(ACTIVITY_TYPE_LABELS.orientation).toBe('Orientation');
    expect(ACTIVITY_TYPE_LABELS.community_service).toBe('Community Service');
    expect(ACTIVITY_TYPE_LABELS.campus_activities).toBe('Campus Activities');
  });
});

describe('academic year and plan repository', () => {
  it('creates a new active year with an empty plan and type targets', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);

    const created = await repository.createAcademicYear(yearInput);

    expect(created.year).toMatchObject({
      label: '2026-27',
      status: 'active',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
    });
    expect(created.plan).toMatchObject({
      academicYearId: created.year.id,
      copiedFromPlanId: null,
      typeTargets: emptyTypeTargets(),
    });
    await expect(repository.listAcademicYears()).resolves.toHaveLength(1);
    await expect(repository.listActionPlans()).resolves.toHaveLength(1);
  });

  it('archives the previous active year when a new year is created', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);

    const first = await repository.createAcademicYear(yearInput);
    const second = await repository.createAcademicYear({
      ...yearInput,
      label: '2027-28',
      startDate: '2027-06-01',
      endDate: '2028-05-31',
    });

    const years = await repository.listAcademicYears();
    expect(years.map((year) => year.status)).toEqual(['active', 'archived']);
    expect(years.find((year) => year.id === second.year.id)?.status).toBe(
      'active',
    );
    expect(years.find((year) => year.id === first.year.id)?.status).toBe(
      'archived',
    );
  });

  it('copies a prior plan into a new year without mutating the source', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);

    const source = await repository.createAcademicYear(yearInput);
    await repository.updateTypeTargets(source.plan.id, {
      orientation: 120,
      community_service: 180,
      campus_activities: 60,
    });
    const custom = await repository.addCustomDefinition(source.plan.id, {
      name: 'Tree Planting',
      activityType: 'community_service',
      description: 'Local campus drive',
      targetMinutes: 90,
    });
    await repository.importPrescribedDefinitions(
      source.plan.id,
      JSON.stringify({
        version: 1,
        definitions: [
          {
            key: 'orientation-induction',
            name: 'Induction Programme',
            activityType: 'orientation',
            targetHours: 2,
          },
        ],
      }),
    );

    const sourceBefore = await db.activityDefinitions
      .where('actionPlanId')
      .equals(source.plan.id)
      .toArray();

    const copied = await repository.createAcademicYear({
      ...yearInput,
      label: '2027-28',
      startDate: '2027-06-01',
      endDate: '2028-05-31',
      copyFromYearId: source.year.id,
    });

    const sourceAfter = await db.activityDefinitions
      .where('actionPlanId')
      .equals(source.plan.id)
      .toArray();
    const copies = await db.activityDefinitions
      .where('actionPlanId')
      .equals(copied.plan.id)
      .toArray();

    expect(sourceAfter).toEqual(sourceBefore);
    expect(copied.plan.copiedFromPlanId).toBe(source.plan.id);
    expect(copied.plan.typeTargets).toEqual({
      orientation: 120,
      community_service: 180,
      campus_activities: 60,
    });
    expect(copies).toHaveLength(2);
    expect(copies.map((definition) => definition.name).sort()).toEqual([
      'Induction Programme',
      'Tree Planting',
    ]);
    expect(copies.every((definition) => definition.id !== custom.id)).toBe(
      true,
    );
    expect(
      copies.find((definition) => definition.source === 'prescribed'),
    ).toMatchObject({
      prescribedKey: 'orientation-induction',
      locked: true,
      targetMinutes: 120,
    });
  });

  it('keeps prescribed definitions immutable and skips existing import keys', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);
    const { plan } = await repository.createAcademicYear(yearInput);

    const firstImport = await repository.importPrescribedDefinitions(
      plan.id,
      JSON.stringify({
        version: 1,
        definitions: [
          {
            key: 'orientation-induction',
            name: 'Induction Programme',
            activityType: 'orientation',
            targetHours: 2,
          },
        ],
      }),
    );
    expect(firstImport).toEqual({ inserted: 1, skipped: 0 });

    const definition = (await repository.listDefinitions())[0]!;
    expect(definition.locked).toBe(true);

    await expect(
      repository.updateCustomDefinition(definition.id, {
        name: 'Renamed',
        activityType: 'campus_activities',
        description: '',
        targetMinutes: 600,
      }),
    ).rejects.toMatchObject({ code: 'prescribed-locked' });
    await expect(
      repository.deleteCustomDefinition(definition.id),
    ).rejects.toMatchObject({ code: 'prescribed-locked' });

    const secondImport = await repository.importPrescribedDefinitions(
      plan.id,
      JSON.stringify({
        version: 1,
        definitions: [
          {
            key: 'ORIENTATION-INDUCTION',
            name: 'Changed name that must not be applied',
            activityType: 'campus_activities',
            targetHours: 9,
          },
        ],
      }),
    );
    expect(secondImport).toEqual({ inserted: 0, skipped: 1 });

    const stored = (await repository.listDefinitions())[0]!;
    expect(stored.name).toBe('Induction Programme');
    expect(stored.activityType).toBe('orientation');
    expect(stored.targetMinutes).toBe(120);
  });

  it('creates, edits and deletes custom definitions only', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);
    const { plan } = await repository.createAcademicYear(yearInput);

    const created = await repository.addCustomDefinition(plan.id, {
      name: 'Clean-up Drive',
      activityType: 'community_service',
      description: 'Local clean-up',
      targetMinutes: 90,
    });
    expect(created).toMatchObject({
      source: 'custom',
      locked: false,
      prescribedKey: null,
    });

    const updated = await repository.updateCustomDefinition(created.id, {
      name: 'Campus Clean-up',
      activityType: 'campus_activities',
      description: 'Updated',
      targetMinutes: 120,
    });
    expect(updated).toMatchObject({
      id: created.id,
      name: 'Campus Clean-up',
      activityType: 'campus_activities',
      targetMinutes: 120,
    });

    await repository.deleteCustomDefinition(created.id);
    await expect(repository.listDefinitions()).resolves.toEqual([]);
  });

  it('blocks edits to archived years until an explicit reopen records a reason', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);
    const { year, plan } = await repository.createAcademicYear(yearInput);
    const definition = await repository.addCustomDefinition(plan.id, {
      name: 'Custom',
      activityType: 'orientation',
      description: '',
      targetMinutes: null,
    });

    await repository.archiveAcademicYear(year.id);

    // A second year makes the reopen rule observable: reopening an archived
    // year archives whichever year is currently active.
    const second = await repository.createAcademicYear({
      ...yearInput,
      label: '2027-28',
      startDate: '2027-06-01',
      endDate: '2028-05-31',
    });
    expect(second.year.status).toBe('active');

    await expect(
      repository.updateTypeTargets(plan.id, {
        orientation: 60,
        community_service: 0,
        campus_activities: 0,
      }),
    ).rejects.toMatchObject({ code: 'archived-year' });
    await expect(
      repository.updateAcademicYear(year.id, {
        ...yearInput,
        label: 'Renamed history',
      }),
    ).rejects.toMatchObject({ code: 'archived-year' });
    await expect(
      repository.updateCustomDefinition(definition.id, {
        name: 'Changed',
        activityType: 'orientation',
        description: '',
        targetMinutes: null,
      }),
    ).rejects.toMatchObject({ code: 'archived-year' });
    await expect(
      repository.addCustomDefinition(plan.id, {
        name: 'Blocked addition',
        activityType: 'orientation',
        description: '',
        targetMinutes: null,
      }),
    ).rejects.toMatchObject({ code: 'archived-year' });
    await expect(
      repository.importPrescribedDefinitions(
        plan.id,
        JSON.stringify({
          version: 1,
          definitions: [
            { key: 'blocked', name: 'Blocked', activityType: 'orientation' },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: 'archived-year' });

    const reopened = await repository.reopenAcademicYear(
      year.id,
      'Correcting a mis-entered target',
    );
    expect(reopened).toMatchObject({
      status: 'active',
      correctionReason: 'Correcting a mis-entered target',
    });

    const years = await repository.listAcademicYears();
    expect(years.find((item) => item.id === year.id)?.status).toBe('active');
    expect(years.find((item) => item.id === second.year.id)?.status).toBe(
      'archived',
    );

    const updated = await repository.updateTypeTargets(plan.id, {
      orientation: 60,
      community_service: 0,
      campus_activities: 0,
    });
    expect(updated.typeTargets.orientation).toBe(60);
  });

  it('rejects duplicate labels and invalid date ranges', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);
    await repository.createAcademicYear(yearInput);

    await expect(
      repository.createAcademicYear({
        ...yearInput,
        label: '2026-27',
        startDate: '2027-06-01',
        endDate: '2028-05-31',
      }),
    ).rejects.toBeInstanceOf(ActionPlanRepositoryError);

    await expect(
      repository.createAcademicYear({
        ...yearInput,
        label: '2028-29',
        startDate: '2028-06-01',
        endDate: '2028-05-31',
      }),
    ).rejects.toMatchObject({ code: 'invalid-input' });
  });

  it('validates imported prescribed definitions without writing partial data', async () => {
    const db = makeDatabase();
    const repository = makeRepository(db);
    const { plan } = await repository.createAcademicYear(yearInput);

    await expect(
      repository.importPrescribedDefinitions(plan.id, '{not json'),
    ).rejects.toMatchObject({ code: 'invalid-import' });
    await expect(
      repository.importPrescribedDefinitions(
        plan.id,
        JSON.stringify({
          version: 1,
          definitions: [
            {
              key: 'dup',
              name: 'First',
              activityType: 'orientation',
            },
            {
              key: 'DUP',
              name: 'Second',
              activityType: 'orientation',
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: 'invalid-import' });

    await expect(repository.listDefinitions()).resolves.toEqual([]);
  });
});

describe('schema v2 -> v3 migration', () => {
  it('preserves the unit profile and adds the plan tables', async () => {
    const name = `nss-plan-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);

    const profile = createDefaultUnitProfile('2026-01-01T00:00:00.000Z');
    profile.schoolName = 'Legacy School';

    const legacy = new Dexie(name);
    legacy.version(2).stores({
      settings: 'id, updatedAt',
      meta: 'key',
    });
    await legacy.open();
    await legacy.table('settings').put(profile);
    await legacy
      .table('meta')
      .put({ key: 'schemaVersion', value: '2', updatedAt: '2026-01-01' });
    legacy.close();

    const db = createDatabase(name);
    openDatabases.push(db);
    const settings = createSettingsRepository(db);

    expect(db.verno).toBe(4);
    await expect(settings.load()).resolves.toEqual(profile);
    await expect(db.meta.get('schemaVersion')).resolves.toMatchObject({
      value: '4',
    });
    await expect(db.academicYears.count()).resolves.toBe(0);
    await expect(db.actionPlans.count()).resolves.toBe(0);
    await expect(db.activityDefinitions.count()).resolves.toBe(0);
    await expect(db.activities.count()).resolves.toBe(0);
    await expect(db.activitySessions.count()).resolves.toBe(0);
  });

  it('migrates the v1 fixture to the current schema', async () => {
    const name = `nss-plan-migration-v1-${crypto.randomUUID()}`;
    databaseNames.push(name);

    const profile = createDefaultUnitProfile('2026-01-01T00:00:00.000Z');
    profile.schoolName = 'Legacy School';

    const legacy = new Dexie(name);
    legacy.version(1).stores({ settings: 'id' });
    await legacy.open();
    await legacy.table('settings').put(profile);
    legacy.close();

    const db = createDatabase(name);
    openDatabases.push(db);

    expect(db.verno).toBe(4);
    await expect(db.settings.get(UNIT_PROFILE_ID)).resolves.toEqual(profile);
    await expect(db.meta.get('schemaVersion')).resolves.toMatchObject({
      value: '4',
    });
  });
});
