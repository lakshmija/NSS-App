import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type NssDatabase } from '../src/data/db';
import { createActionPlanRepository } from '../src/data/action-plan-repository';
import { createActivityRepository } from '../src/data/activity-repository';
import { createAttendanceRepository } from '../src/data/attendance-repository';
import { createFinanceRepository } from '../src/data/finance-repository';
import { ActionPlanController } from '../src/features/action-plan/action-plan-controller';
import { sessionInputSchema } from '../src/data/schemas';
import { type Activity, type ActivitySession } from '../src/domain/activity';
import { buildActivityContributions, buildPlanProgress } from '../src/domain/plan-progress';
import { parseHoursInput } from '../src/shared/duration';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

let activityIdCounter = 0;
const nextActivityId = (): string => `act-${++activityIdCounter}`;

function makeDatabase(): NssDatabase {
  const name = `nss-activities-${crypto.randomUUID()}`;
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

const yearInput = {
  label: '2026-27',
  startDate: '2026-06-01',
  endDate: '2027-05-31',
  copyFromYearId: null,
};

function activityInput(
  actionPlanId: string,
  overrides: Partial<{
    parentActivityId: string | null;
    source: 'prescribed' | 'custom';
    prescribedKey: string | null;
    activityType: 'orientation' | 'community_service' | 'campus_activities';
    name: string;
    description: string;
    targetMinutes: number | null;
  }> = {},
) {
  return {
    actionPlanId,
    parentActivityId: overrides.parentActivityId ?? null,
    definitionId: null,
    source: overrides.source ?? ('custom' as const),
    prescribedKey: overrides.prescribedKey ?? null,
    activityType: overrides.activityType ?? ('community_service' as const),
    name: overrides.name ?? 'Recorded Activity',
    description: overrides.description ?? '',
    targetMinutes: overrides.targetMinutes ?? null,
  };
}

describe('activity domain helpers', () => {
  it('builds plan contributions from sessions without deduplicating parent and child sessions', () => {
    const parent: Activity = {
      id: 'act-main',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: 'def-1',
      source: 'prescribed',
      prescribedKey: 'community-outreach',
      activityType: 'community_service',
      name: 'Community Outreach',
      description: '',
      status: 'active',
      targetMinutes: 120,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    };
    const child: Activity = {
      ...parent,
      id: 'act-child',
      parentActivityId: 'act-main',
      source: 'custom',
      prescribedKey: null,
      activityType: 'campus_activities',
      name: 'Campus Drive',
      definitionId: null,
      sortOrder: 2,
    };
    const sessions: ActivitySession[] = [
      {
        id: 'ses-1',
        activityId: 'act-main',
        date: '2026-09-12',
        minutes: 120,
        description: '',
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
      {
        id: 'ses-2',
        activityId: 'act-child',
        date: '2026-09-19',
        minutes: 60,
        description: '',
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
      {
        id: 'ses-3',
        activityId: 'act-child',
        date: '2026-09-26',
        minutes: 60,
        description: '',
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
    ];

    const contributions = buildActivityContributions([parent, child], sessions);

    expect(contributions).toHaveLength(3);
    expect(contributions.map((contribution) => contribution.minutes)).toEqual([
      120,
      60,
      60,
    ]);

    const progress = buildPlanProgress(
      {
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
      },
      [],
      contributions,
    );

    expect(progress.typeCompleted.community_service).toBe(120);
    expect(progress.typeCompleted.campus_activities).toBe(120);
    expect(progress.typeProgress.community_service.completedMinutes).toBe(120);
    expect(progress.typeProgress.campus_activities.completedMinutes).toBe(120);
  });

  it('ignores sessions of archived activities', () => {
    const activity: Activity = {
      id: 'act-archived',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'orientation',
      name: 'Old Event',
      description: '',
      status: 'archived',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    };
    const sessions: ActivitySession[] = [
      {
        id: 'ses-archived',
        activityId: 'act-archived',
        date: '2026-08-01',
        minutes: 60,
        description: '',
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
    ];

    expect(buildActivityContributions([activity], sessions)).toEqual([]);
  });

  it('converts decimal session hours to whole minutes once at the edge', () => {
    expect(parseHoursInput('1.5')).toBe(90);
    expect(parseHoursInput('0.25')).toBe(15);
    expect(parseHoursInput('')).toBeNull();
  });
});

describe('activity repository', () => {
  it('records a main activity and a subactivity and sums multiple sessions', async () => {
    const db = makeDatabase();
    const repository = createActionPlanRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const { plan } = await repository.createAcademicYear(yearInput);

    const main = await activityRepository.createActivity(
      activityInput(plan.id, { name: 'Health Camp', activityType: 'community_service', targetMinutes: 120 }),
    );
    const sub = await activityRepository.createActivity(
      activityInput(plan.id, {
        parentActivityId: main.id,
        name: 'Medical Camp',
        activityType: 'campus_activities',
      }),
    );

    expect(main.parentActivityId).toBeNull();
    expect(sub.parentActivityId).toBe(main.id);

    await activityRepository.createSession({
      activityId: main.id,
      date: '2026-09-12',
      minutes: 120,
    });
    await activityRepository.createSession({
      activityId: sub.id,
      date: '2026-09-19',
      minutes: 60,
    });
    await activityRepository.createSession({
      activityId: sub.id,
      date: '2026-09-26',
      minutes: 60,
    });

    const activities = await activityRepository.listActivities(plan.id);
    expect(activities).toHaveLength(2);

    const mainSessions = await activityRepository.listSessions(main.id);
    expect(mainSessions).toHaveLength(1);
    expect(mainSessions[0]?.minutes).toBe(120);

    const subSessions = await activityRepository.listSessions(sub.id);
    expect(subSessions).toHaveLength(2);
    expect(subSessions.reduce((sum, session) => sum + session.minutes, 0)).toBe(120);

    const contributions = buildActivityContributions(activities, [
      ...mainSessions,
      ...subSessions,
    ]);
    expect(contributions).toHaveLength(3);
  });

  it('rejects a subactivity that would create a third hierarchy level', async () => {
    const db = makeDatabase();
    const repository = createActionPlanRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const { plan } = await repository.createAcademicYear(yearInput);

    const main = await activityRepository.createActivity(
      activityInput(plan.id, { name: 'Main Event', activityType: 'orientation' }),
    );
    const sub = await activityRepository.createActivity(
      activityInput(plan.id, { parentActivityId: main.id, name: 'Sub Event' }),
    );

    await expect(
      activityRepository.createActivity(
        activityInput(plan.id, { parentActivityId: sub.id, name: 'Too Deep' }),
      ),
    ).rejects.toMatchObject({
      code: 'depth-exceeded',
      name: 'ActivityRepositoryError',
    });

    const activities = await activityRepository.listActivities(plan.id);
    expect(activities).toHaveLength(2);
  });

  it('rejects invalid session input and missing activities', async () => {
    const db = makeDatabase();
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });

    expect(
      sessionInputSchema.safeParse({ date: '2026-13-40', minutes: 60 }).success,
    ).toBe(false);
    expect(
      sessionInputSchema.safeParse({ date: '2026-09-12', minutes: 0 }).success,
    ).toBe(false);
    expect(
      sessionInputSchema.safeParse({ date: '2026-09-12', minutes: 60 }).success,
    ).toBe(true);

    await expect(
      activityRepository.createSession({
        activityId: 'missing-activity',
        date: '2026-09-12',
        minutes: 60,
      }),
    ).rejects.toMatchObject({ code: 'not-found' });

    await expect(activityRepository.getActivity('missing-activity')).rejects.toMatchObject({
      code: 'not-found',
    });
  });
});

describe('activity archive and deletion guards', () => {
  it('archives activities and blocks writes to archived years', async () => {
    const db = makeDatabase();
    const repository = createActionPlanRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const { plan } = await repository.createAcademicYear(yearInput);
    const activity = await activityRepository.createActivity(
      activityInput(plan.id, { name: 'Event', activityType: 'orientation' }),
    );

    const archived = await activityRepository.archiveActivity(activity.id);
    expect(archived.status).toBe('archived');

    await repository.archiveAcademicYear(
      (
        await repository.listAcademicYears()
      )[0]!.id,
    );
    await expect(
      activityRepository.createActivity(activityInput(plan.id, { name: 'Blocked' })),
    ).rejects.toMatchObject({ code: 'archived-year' });
  });

  it('deletes an activity subtree and its sessions in one transaction', async () => {
    const db = makeDatabase();
    const repository = createActionPlanRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const { plan } = await repository.createAcademicYear(yearInput);
    const main = await activityRepository.createActivity(
      activityInput(plan.id, { name: 'Main Event', activityType: 'orientation' }),
    );
    const sub = await activityRepository.createActivity(
      activityInput(plan.id, { parentActivityId: main.id, name: 'Sub Event' }),
    );
    await activityRepository.createSession({ activityId: main.id, date: '2026-09-12', minutes: 60 });
    await activityRepository.createSession({ activityId: sub.id, date: '2026-09-19', minutes: 60 });

    await activityRepository.deleteActivity(main.id);

    await expect(activityRepository.getActivity(main.id)).rejects.toMatchObject({
      code: 'not-found',
    });
    await expect(activityRepository.getActivity(sub.id)).rejects.toMatchObject({
      code: 'not-found',
    });
    await expect(activityRepository.listSessions(main.id)).resolves.toHaveLength(0);
  });
});

describe('schema v3 -> v4 migration', () => {
  it('upgrades a legacy v3 database to the recorded activity schema', async () => {
    const name = `nss-activities-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);

    const legacy = new Dexie(name);
    legacy.version(3).stores({
      settings: 'id, updatedAt',
      meta: 'key',
      academicYears: 'id, status, startDate, endDate, label',
      actionPlans: 'id, &academicYearId, copiedFromPlanId',
      activityDefinitions:
        'id, actionPlanId, activityType, source, prescribedKey, [actionPlanId+prescribedKey], sortOrder',
    });
    await legacy.open();
    await legacy.table('academicYears').put({
      id: 'year-1',
      label: '2026-27',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      status: 'active',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    await legacy.table('actionPlans').put({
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
    });
    legacy.close();

    const db = createDatabase(name);
    openDatabases.push(db);
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });

    expect(db.verno).toBe(7);
    expect(await db.academicYears.count()).toBe(1);
    expect(await db.actionPlans.count()).toBe(1);
    expect(await db.activityDefinitions.count()).toBe(0);
    // v4 adds the recorded activity tables; a v3 database upgrades into empty ones.
    expect(await db.activities.count()).toBe(0);
    expect(await db.activitySessions.count()).toBe(0);
    await expect(db.meta.get('schemaVersion')).resolves.toMatchObject({
      key: 'schemaVersion',
      value: '7',
    });

    // Recorded activities created after the upgrade are preserved and readable.
    const activity = await activityRepository.createActivity(
      activityInput('plan-1', {
        name: 'Health Camp',
        activityType: 'community_service',
        targetMinutes: 120,
      }),
    );
    expect(activity.status).toBe('active');
    const session = await activityRepository.createSession({
      activityId: activity.id,
      date: '2026-09-12',
      minutes: 120,
    });
    expect(session.minutes).toBe(120);
    expect(await activityRepository.listSessions(activity.id)).toHaveLength(1);
    expect(await activityRepository.getActivity(activity.id)).toMatchObject({
      name: 'Health Camp',
    });
  });
});

describe('activity-led session workflow (controller state)', () => {
  async function fixture() {
    const db = makeDatabase();
    const actionPlanRepository = createActionPlanRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const activityRepository = createActivityRepository(db, {
      now: () => '2026-12-07T10:00:00.000Z',
      newId: nextActivityId,
    });
    const { plan } = await actionPlanRepository.createAcademicYear(yearInput);
    const first = await activityRepository.createActivity(
      activityInput(plan.id, { name: 'Health Camp' }),
    );
    const second = await activityRepository.createActivity(
      activityInput(plan.id, {
        name: 'Induction Day',
        activityType: 'orientation',
      }),
    );
    const session = await activityRepository.createSession({
      activityId: second.id,
      date: '2026-09-12',
      minutes: 90,
      description: 'Welcomed new volunteers',
    });
    const controller = new ActionPlanController(
      actionPlanRepository,
      activityRepository,
      createAttendanceRepository(db),
      createFinanceRepository(db),
      { onChange: () => undefined },
    );
    await controller.load();
    return { controller, first, second, session };
  }

  it('opens the owning activity edit page for add-session and edit-session shortcuts', async () => {
    const { controller, first, second, session } = await fixture();

    expect(controller.activitiesView().editingActivityId).toBeNull();

    // Dashboard "add session" opens that activity's page with the scoped
    // add-session form open inside it.
    controller.beginAddSession(second.id);
    let view = controller.activitiesView();
    expect(view.editingActivityId).toBe(second.id);
    expect(view.sessionActivityId).toBe(second.id);
    expect(view.editingSessionId).toBeNull();

    // Dashboard "edit session" opens the session's own activity page.
    controller.beginEditSession(session.id);
    view = controller.activitiesView();
    expect(view.editingActivityId).toBe(session.activityId);
    expect(view.editingSessionId).toBe(session.id);
    expect(view.sessionActivityId).toBeNull();

    // Cancelling the session editor stays inside the activity.
    controller.handleAction('cancel-edit-session', {} as DOMStringMap);
    view = controller.activitiesView();
    expect(view.editingSessionId).toBeNull();
    expect(view.editingActivityId).toBe(second.id);

    // Back to activities returns to the list.
    controller.handleAction('back-to-activities', {} as DOMStringMap);
    view = controller.activitiesView();
    expect(view.editingActivityId).toBeNull();
    expect(view.sessionActivityId).toBeNull();

    // Starting an add-session from the list opens its activity first.
    controller.handleAction('start-add-session', {
      activityId: first.id,
    } as DOMStringMap);
    view = controller.activitiesView();
    expect(view.editingActivityId).toBe(first.id);
    expect(view.sessionActivityId).toBe(first.id);

    // Activity money also opens (and stays on) the activity edit page.
    controller.handleAction('start-activity-finance', {
      activityId: first.id,
      financeDirection: 'outgoing',
    } as DOMStringMap);
    view = controller.activitiesView();
    expect(view.editingActivityId).toBe(first.id);
    expect(view.financeActivityId).toBe(first.id);
    expect(view.sessionActivityId).toBeNull();
  });
});
