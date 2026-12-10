/**
 * Typed repository for recorded activities, subactivities and sessions.
 *
 * UI code never touches Dexie tables directly. Repository methods enforce the
 * domain invariants even when the UI is bypassed:
 * - the activity hierarchy has exactly two levels; subactivities cannot have
 *   children and the repository rejects deeper trees;
 * - recorded activities inherit their academic year through the linked plan, so
 *   archived years stay read-only until explicitly reopened;
 * - prescribed activities are read-only system records;
 * - deleting an activity removes its subactivity subtree and dated sessions in
 *   one transaction after an explicit confirmation.
 */
import type { NssDatabase } from './db';
import {
  actionPlanSchema,
  activityInputSchema,
  activitySchema,
  activitySessionSchema,
  academicYearSchema,
  sessionInputSchema,
  type ActivitySessionRow,
} from './schemas';
import type { Activity, ActivityInput, ActivitySession } from '../domain/activity';
import type { ActionPlan } from '../domain/action-plan';
import {
  FUNDING_CATEGORIES,
  type FundingCategory,
} from '../domain/finance';

export type ActivityErrorCode =
  | 'not-found'
  | 'invalid-input'
  | 'depth-exceeded'
  | 'archived-year'
  | 'prescribed-locked'
  | 'activity-archived'
  | 'financial-link'
  | 'funding-child'
  | 'funding-conflict';

export class ActivityRepositoryError extends Error {
  constructor(
    readonly code: ActivityErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ActivityRepositoryError';
  }
}

export interface ActivityRepository {
  listActivities(planId?: string): Promise<Activity[]>;
  listSessions(activityId?: string): Promise<ActivitySession[]>;
  getActivity(id: string): Promise<Activity>;
  createActivity(input: ActivityInput): Promise<Activity>;
  updateActivity(id: string, input: ActivityInput): Promise<Activity>;
  archiveActivity(id: string): Promise<Activity>;
  deleteActivity(id: string): Promise<void>;
  /**
   * Assign or clear the one funding category of a main event. Subactivities
   * inherit it and can never carry their own.
   */
  setFundingCategory(
    id: string,
    category: FundingCategory | null,
  ): Promise<Activity>;
  createSession(input: {
    activityId: string;
    date: string;
    minutes: number;
    description?: string;
  }): Promise<ActivitySession>;
  updateSession(
    id: string,
    input: { date: string; minutes: number; description?: string },
  ): Promise<ActivitySession>;
  deleteSession(id: string): Promise<void>;
}

export interface ActivityRepositoryOptions {
  now?: () => string;
  newId?: () => string;
}

function invalidStoredData(): ActivityRepositoryError {
  return new ActivityRepositoryError(
    'invalid-input',
    'Stored activity data is unreadable. Nothing was changed.',
  );
}

function compareActivities(left: Activity, right: Activity): number {
  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder;
  }
  return left.name.localeCompare(right.name);
}

export function createActivityRepository(
  db: NssDatabase,
  options: ActivityRepositoryOptions = {},
): ActivityRepository {
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => crypto.randomUUID());

  async function readActivity(id: string): Promise<Activity> {
    const raw: unknown = await db.activities.get(id);
    if (raw === undefined) {
      throw new ActivityRepositoryError(
        'not-found',
        'That activity no longer exists.',
      );
    }
    const parsed = activitySchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readEditablePlan(planId: string): Promise<ActionPlan> {
    const raw: unknown = await db.actionPlans.get(planId);
    if (raw === undefined) {
      throw new ActivityRepositoryError(
        'not-found',
        'That action plan no longer exists.',
      );
    }
    const parsed = actionPlanSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    const plan: ActionPlan = parsed.data;

    const yearRaw: unknown = await db.academicYears.get(plan.academicYearId);
    if (yearRaw === undefined) {
      throw new ActivityRepositoryError(
        'not-found',
        'That academic year no longer exists.',
      );
    }
    const year = academicYearSchema.safeParse(yearRaw);
    if (!year.success) throw invalidStoredData();
    if (year.data.status !== 'active') {
      throw new ActivityRepositoryError(
        'archived-year',
        'Archived academic years are read-only. Reopen the year for correction first.',
      );
    }
    return plan;
  }

  async function validateParentFor(
    parentActivityId: string,
    actionPlanId: string,
    exceptId?: string,
  ): Promise<Activity> {
    const parent = await db.activities.get(parentActivityId);
    if (parent === undefined) {
      throw new ActivityRepositoryError(
        'not-found',
        'That parent activity no longer exists.',
      );
    }
    if (parent.parentActivityId !== null) {
      throw new ActivityRepositoryError(
        'depth-exceeded',
        'Subactivities cannot have children. The activity hierarchy has at most two levels.',
      );
    }
    if (parent.actionPlanId !== actionPlanId) {
      throw new ActivityRepositoryError(
        'invalid-input',
        'The parent activity belongs to a different action plan.',
      );
    }
    if (parent.id === exceptId) {
      throw new ActivityRepositoryError(
        'invalid-input',
        'An activity cannot be its own parent.',
      );
    }
    return parent;
  }

  async function childrenOf(
    parentActivityId: string,
    actionPlanId: string,
  ): Promise<Activity[]> {
    const rows: unknown[] = await db.activities
      .where('parentActivityId')
      .equals(parentActivityId)
      .toArray();
    const parsed = rows
      .map((row) => {
        const result = activitySchema.safeParse(row);
        if (!result.success) throw invalidStoredData();
        return result.data;
      })
      .filter((row) => row.actionPlanId === actionPlanId);
    return parsed.sort(compareActivities);
  }

  async function descendantsOf(
    activityId: string,
    actionPlanId: string,
  ): Promise<string[]> {
    const ids: string[] = [];
    for (const child of await childrenOf(activityId, actionPlanId)) {
      ids.push(child.id);
      ids.push(...(await descendantsOf(child.id, actionPlanId)));
    }
    return ids;
  }

  return {
    async listActivities(planId?: string): Promise<Activity[]> {
      const rows: unknown[] = planId
        ? await db.activities
            .where('actionPlanId')
            .equals(planId)
            .toArray()
        : await db.activities.toArray();
      const parsed = rows
        .map((row) => {
          const result = activitySchema.safeParse(row);
          if (!result.success) throw invalidStoredData();
          return result.data;
        })
        .filter((activity) => (planId ? activity.actionPlanId === planId : true))
        .sort(compareActivities);
      return parsed;
    },

    async listSessions(activityId?: string): Promise<ActivitySession[]> {
      const rows: unknown[] = activityId
        ? await db.activitySessions
            .where('activityId')
            .equals(activityId)
            .toArray()
        : await db.activitySessions.toArray();
      const parsed = rows
        .map((row) => {
          const result = activitySessionSchema.safeParse(row);
          if (!result.success) throw invalidStoredData();
          return result.data;
        })
        .filter((session) => (activityId ? session.activityId === activityId : true))
        .sort((left, right) => left.date.localeCompare(right.date));
      return parsed;
    },

    async getActivity(id: string): Promise<Activity> {
      const activity = await readActivity(id);
      return activity;
    },

    async createActivity(input: ActivityInput): Promise<Activity> {
      const parsed = activityInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ActivityRepositoryError(
          'invalid-input',
          'Check the activity fields and try again.',
        );
      }

      await readEditablePlan(parsed.data.actionPlanId);
      let parent: Activity | null = null;
      if (parsed.data.parentActivityId) {
        parent = await validateParentFor(
          parsed.data.parentActivityId,
          parsed.data.actionPlanId,
        );
      }

      const timestamp = now();
      const siblings = await db.activities
        .where('actionPlanId')
        .equals(parsed.data.actionPlanId)
        .toArray();
      const sameParent = parent
        ? siblings.filter((row) => row.parentActivityId === parent.id)
        : siblings.filter((row) => row.parentActivityId === null);
      const maxSortOrder = sameParent.reduce(
        (max, row) => Math.max(max, row.sortOrder),
        0,
      );

      const activity: Activity = {
        id: newId(),
        actionPlanId: parsed.data.actionPlanId,
        parentActivityId: parent ? parent.id : null,
        definitionId: parsed.data.definitionId,
        source: parsed.data.source,
        prescribedKey: parsed.data.prescribedKey,
        activityType: parsed.data.activityType,
        name: parsed.data.name,
        description: parsed.data.description,
        status: 'active',
        targetMinutes: parsed.data.targetMinutes,
        fundingCategory: null,
        sortOrder: maxSortOrder + 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      return db.transaction('rw', db.activities, async () => {
        await db.activities.add(activity);
        return activity;
      });
    },

    async updateActivity(
      id: string,
      input: ActivityInput,
    ): Promise<Activity> {
      const existing = await readActivity(id);
      await readEditablePlan(existing.actionPlanId);
      if (existing.status === 'archived') {
        throw new ActivityRepositoryError(
          'activity-archived',
          'Archived activities are read-only history and cannot be edited.',
        );
      }
      if (existing.source === 'prescribed') {
        throw new ActivityRepositoryError(
          'prescribed-locked',
          'Prescribed activities are read-only system records and cannot be changed.',
        );
      }
      if (input.parentActivityId && input.parentActivityId !== existing.id) {
        await validateParentFor(input.parentActivityId, existing.actionPlanId, existing.id);
      }

      const updated: Activity = { ...existing, ...input, updatedAt: now() };
      return db.transaction('rw', db.activities, async () => {
        await db.activities.put(updated);
        return updated;
      });
    },

    async archiveActivity(id: string): Promise<Activity> {
      const existing = await readActivity(id);
      await readEditablePlan(existing.actionPlanId);
      if (existing.source === 'prescribed') {
        throw new ActivityRepositoryError(
          'prescribed-locked',
          'Prescribed activities are read-only system records and cannot be changed.',
        );
      }
      const timestamp = now();
      const archived: Activity = {
        ...existing,
        status: 'archived',
        updatedAt: timestamp,
      };
      return db.transaction('rw', db.activities, async () => {
        await db.activities.put(archived);
        return archived;
      });
    },

    async setFundingCategory(
      id: string,
      category: FundingCategory | null,
    ): Promise<Activity> {
      if (
        category !== null &&
        !(FUNDING_CATEGORIES as readonly string[]).includes(category)
      ) {
        throw new ActivityRepositoryError(
          'invalid-input',
          'Choose a known funding category.',
        );
      }
      const existing = await readActivity(id);
      await readEditablePlan(existing.actionPlanId);
      if (existing.parentActivityId !== null) {
        throw new ActivityRepositoryError(
          'funding-child',
          'A subactivity inherits its main event funding category and cannot carry its own.',
        );
      }
      if ((existing.fundingCategory ?? null) === category) return existing;

      const childIds = (await childrenOf(id, existing.actionPlanId)).map(
        (child) => child.id,
      );
      const linked = await db.financialTransactions
        .where('activityId')
        .anyOf([id, ...childIds])
        .toArray();
      const conflict = linked.find(
        (transaction) => transaction.fundingCategory !== category,
      );
      if (conflict) {
        throw new ActivityRepositoryError(
          'funding-conflict',
          'Posted transactions for this event use a different funding category. Correct those transactions before changing the event category.',
        );
      }

      const updated: Activity = {
        ...existing,
        fundingCategory: category,
        updatedAt: now(),
      };
      return db.transaction('rw', db.activities, async () => {
        await db.activities.put(updated);
        return updated;
      });
    },

    async deleteActivity(id: string): Promise<void> {
      const existing = await readActivity(id);
      await readEditablePlan(existing.actionPlanId);
      const subtree = [existing.id, ...(await descendantsOf(existing.id, existing.actionPlanId))];

      // Financial history must stay traceable to a real event. Archived
      // activities remain valid targets; a hard delete of a linked event would
      // orphan posted ledger rows, so it is rejected.
      const linkedTransactions = await db.financialTransactions
        .where('activityId')
        .anyOf(subtree)
        .count();
      if (linkedTransactions > 0) {
        throw new ActivityRepositoryError(
          'financial-link',
          'This activity has linked financial transactions. Archive it instead of deleting it so the ledger history stays intact.',
        );
      }

      return db.transaction(
        'rw',
        db.activities,
        db.activitySessions,
        db.activityAttendance,
        async () => {
          const sessionIds: string[] = [];
          const sessions = await db.activitySessions
            .where('activityId')
            .anyOf(subtree)
            .toArray();
          sessionIds.push(...sessions.map((session) => session.id));
          if (sessionIds.length > 0) {
            await db.activityAttendance
              .where('sessionId')
              .anyOf(sessionIds)
              .delete();
            await db.activitySessions.bulkDelete(sessionIds);
          }
          await db.activities.bulkDelete(subtree);
        },
      );
    },

    async createSession(input: {
      activityId: string;
      date: string;
      minutes: number;
      description?: string;
    }): Promise<ActivitySession> {
      const parsed = sessionInputSchema.safeParse({
        date: input.date,
        minutes: input.minutes,
        description: input.description ?? '',
      });
      if (!parsed.success) {
        throw new ActivityRepositoryError(
          'invalid-input',
          'Check the session fields and try again.',
        );
      }
      const activity = await readActivity(input.activityId);
      await readEditablePlan(activity.actionPlanId);

      const timestamp = now();
      const session: ActivitySession = {
        id: newId(),
        activityId: activity.id,
        date: parsed.data.date,
        minutes: parsed.data.minutes,
        description: parsed.data.description,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      return db.transaction('rw', db.activitySessions, async () => {
        await db.activitySessions.add(session);
        return session;
      });
    },

    async updateSession(
      id: string,
      input: { date: string; minutes: number; description?: string },
    ): Promise<ActivitySession> {
      const parsed = sessionInputSchema.safeParse({
        date: input.date,
        minutes: input.minutes,
        description: input.description ?? '',
      });
      if (!parsed.success) {
        throw new ActivityRepositoryError(
          'invalid-input',
          'Check the session fields and try again.',
        );
      }
      const existing = await readSessionRow(db, id);
      const activity = await readActivity(existing.activityId);
      await readEditablePlan(activity.actionPlanId);

      const updated: ActivitySession = { ...existing, ...parsed.data, updatedAt: now() };
      return db.transaction('rw', db.activitySessions, async () => {
        await db.activitySessions.put(updated);
        return updated;
      });
    },

    async deleteSession(id: string): Promise<void> {
      const existing = await readSessionRow(db, id);
      const activity = await readActivity(existing.activityId);
      await readEditablePlan(activity.actionPlanId);
      // Posted money linked to this session is audit history: deleting the
      // session would orphan those ledger rows, so refuse (like activities).
      const linkedTransactions = await db.financialTransactions
        .where('sessionId')
        .equals(id)
        .count();
      if (linkedTransactions > 0) {
        throw new ActivityRepositoryError(
          'financial-link',
          'This session has recorded money. Correct or reverse it in Finance instead of deleting the session.',
        );
      }
      return db.transaction(
        'rw',
        db.activitySessions,
        db.activityAttendance,
        async () => {
          await db.activityAttendance.where('sessionId').equals(id).delete();
          await db.activitySessions.delete(id);
        },
      );
    },
  };
}

async function readSessionRow(
  db: NssDatabase,
  id: string,
): Promise<ActivitySessionRow> {
  const raw: unknown = await db.activitySessions.get(id);
  if (raw === undefined) {
    throw new ActivityRepositoryError(
      'not-found',
      'That session no longer exists.',
    );
  }
  const parsed = activitySessionSchema.safeParse(raw);
  if (!parsed.success) throw invalidStoredData();
  return parsed.data;
}
