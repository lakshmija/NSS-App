/**
 * Typed repository for academic years, annual action plans and plan definitions.
 *
 * UI code never touches Dexie tables directly. Repository methods enforce the
 * domain invariants even when the UI is bypassed:
 * - prescribed definitions cannot be renamed, retyped, retargeted or deleted;
 * - archived academic years are read-only until the explicit reopen flow;
 * - copying a plan creates independent definitions and never mutates the source;
 * - all multi-record writes run in one IndexedDB transaction.
 */
import type { NssDatabase } from './db';
import {
  academicYearInputSchema,
  academicYearSchema,
  actionPlanSchema,
  activityDefinitionSchema,
  customDefinitionInputSchema,
  prescribedDefinitionImportSchema,
  typeTargetsSchema,
} from './schemas';
import {
  clonedDefinitionSource,
  definitionLockedFor,
  emptyTypeTargets,
  type AcademicYear,
  type AcademicYearInput,
  type ActionPlan,
  type ActivityDefinition,
  type CustomDefinitionInput,
  type TypeTargets,
} from '../domain/action-plan';
import { hoursNumberToMinutes } from '../shared/duration';

export type ActionPlanErrorCode =
  | 'not-found'
  | 'archived-year'
  | 'prescribed-locked'
  | 'duplicate-label'
  | 'invalid-input'
  | 'invalid-import'
  | 'invalid-stored-data'
  | 'definition-in-use';

export class ActionPlanRepositoryError extends Error {
  constructor(
    readonly code: ActionPlanErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ActionPlanRepositoryError';
  }
}

export interface CreateAcademicYearResult {
  year: AcademicYear;
  plan: ActionPlan;
}

export interface ImportPrescribedResult {
  inserted: number;
  skipped: number;
}

export interface ActionPlanRepository {
  listAcademicYears(): Promise<AcademicYear[]>;
  listActionPlans(): Promise<ActionPlan[]>;
  listDefinitions(): Promise<ActivityDefinition[]>;
  createAcademicYear(
    input: AcademicYearInput,
  ): Promise<CreateAcademicYearResult>;
  updateAcademicYear(
    id: string,
    input: AcademicYearInput,
  ): Promise<AcademicYear>;
  archiveAcademicYear(id: string): Promise<AcademicYear>;
  reopenAcademicYear(id: string, reason: string): Promise<AcademicYear>;
  updateTypeTargets(
    planId: string,
    targets: TypeTargets,
  ): Promise<ActionPlan>;
  addCustomDefinition(
    planId: string,
    input: CustomDefinitionInput,
  ): Promise<ActivityDefinition>;
  updateCustomDefinition(
    id: string,
    input: CustomDefinitionInput,
  ): Promise<ActivityDefinition>;
  deleteCustomDefinition(id: string): Promise<void>;
  importPrescribedDefinitions(
    planId: string,
    jsonText: string,
  ): Promise<ImportPrescribedResult>;
}

export interface ActionPlanRepositoryOptions {
  now?: () => string;
  newId?: () => string;
}

function invalidStoredData(): ActionPlanRepositoryError {
  return new ActionPlanRepositoryError(
    'invalid-stored-data',
    'Stored plan data is unreadable. Nothing was changed.',
  );
}

function byStartDateDescending(left: AcademicYear, right: AcademicYear): number {
  if (left.startDate === right.startDate) {
    return left.label.localeCompare(right.label);
  }
  return left.startDate < right.startDate ? 1 : -1;
}

export function createActionPlanRepository(
  db: NssDatabase,
  options: ActionPlanRepositoryOptions = {},
): ActionPlanRepository {
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => crypto.randomUUID());

  async function readYear(id: string): Promise<AcademicYear> {
    const raw: unknown = await db.academicYears.get(id);
    if (raw === undefined) {
      throw new ActionPlanRepositoryError(
        'not-found',
        'That academic year no longer exists.',
      );
    }
    const parsed = academicYearSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readPlan(id: string): Promise<ActionPlan> {
    const raw: unknown = await db.actionPlans.get(id);
    if (raw === undefined) {
      throw new ActionPlanRepositoryError(
        'not-found',
        'That action plan no longer exists.',
      );
    }
    const parsed = actionPlanSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readDefinition(id: string): Promise<ActivityDefinition> {
    const raw: unknown = await db.activityDefinitions.get(id);
    if (raw === undefined) {
      throw new ActionPlanRepositoryError(
        'not-found',
        'That activity definition no longer exists.',
      );
    }
    const parsed = activityDefinitionSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function assertYearEditable(yearId: string): Promise<AcademicYear> {
    const year = await readYear(yearId);
    if (year.status !== 'active') {
      throw new ActionPlanRepositoryError(
        'archived-year',
        'Archived academic years are read-only. Reopen the year for correction first.',
      );
    }
    return year;
  }

  async function assertPlanEditable(planId: string) {
    const plan = await readPlan(planId);
    await assertYearEditable(plan.academicYearId);
    return plan;
  }

  async function ensureUniqueLabel(
    label: string,
    exceptId: string | null,
  ): Promise<void> {
    const normalised = label.toLowerCase();
    const conflict = await db.academicYears
      .filter(
        (year) =>
          year.id !== exceptId &&
          year.label.toLowerCase() === normalised,
      )
      .first();
    if (conflict) {
      throw new ActionPlanRepositoryError(
        'duplicate-label',
        `The label "${label}" is already used by another academic year.`,
      );
    }
  }

  return {
    async listAcademicYears(): Promise<AcademicYear[]> {
      const rows: unknown[] = await db.academicYears.toArray();
      const parsed = rows.map((row) => {
        const result = academicYearSchema.safeParse(row);
        if (!result.success) throw invalidStoredData();
        return result.data;
      });
      return parsed.sort(byStartDateDescending);
    },

    async listActionPlans(): Promise<ActionPlan[]> {
      const rows: unknown[] = await db.actionPlans.toArray();
      return rows.map((row) => {
        const result = actionPlanSchema.safeParse(row);
        if (!result.success) throw invalidStoredData();
        return result.data;
      });
    },

    async listDefinitions(): Promise<ActivityDefinition[]> {
      const rows: unknown[] = await db.activityDefinitions.toArray();
      const parsed = rows.map((row) => {
        const result = activityDefinitionSchema.safeParse(row);
        if (!result.success) throw invalidStoredData();
        return result.data;
      });
      return parsed.sort(
        (left, right) =>
          left.sortOrder - right.sortOrder ||
          left.name.localeCompare(right.name),
      );
    },

    async createAcademicYear(
      input: AcademicYearInput,
    ): Promise<CreateAcademicYearResult> {
      const parsed = academicYearInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ActionPlanRepositoryError(
          'invalid-input',
          'Check the academic-year fields and try again.',
        );
      }

      const copyFromYearId = parsed.data.copyFromYearId ?? null;
      let sourcePlan: ActionPlan | null = null;
      let sourceDefinitions: ActivityDefinition[] = [];

      if (copyFromYearId) {
        const foundPlan = await db.actionPlans
          .where('academicYearId')
          .equals(copyFromYearId)
          .first();
        if (!foundPlan) {
          throw new ActionPlanRepositoryError(
            'not-found',
            'The plan selected to copy does not exist.',
          );
        }
        const parsedPlan = actionPlanSchema.safeParse(foundPlan);
        if (!parsedPlan.success) throw invalidStoredData();
        sourcePlan = parsedPlan.data;
        const sourcePlanId = parsedPlan.data.id;
        const definitionRows: unknown[] = await db.activityDefinitions
          .where('actionPlanId')
          .equals(sourcePlanId)
          .toArray();
        sourceDefinitions = definitionRows.map((row) => {
          const result = activityDefinitionSchema.safeParse(row);
          if (!result.success) throw invalidStoredData();
          return result.data;
        });
      }

      const timestamp = now();
      const yearId = newId();
      const planId = newId();

      return db.transaction(
        'rw',
        db.academicYears,
        db.actionPlans,
        db.activityDefinitions,
        async () => {
          await ensureUniqueLabel(parsed.data.label, null);

          // Exactly one year is active. Creating a year archives the previous
          // active year, making it read-only history until explicitly reopened.
          await db.academicYears
            .where('status')
            .equals('active')
            .modify((year) => {
              year.status = 'archived';
              year.archivedAt = timestamp;
              year.updatedAt = timestamp;
            });

          const year: AcademicYear = {
            id: yearId,
            label: parsed.data.label,
            startDate: parsed.data.startDate,
            endDate: parsed.data.endDate,
            status: 'active',
            createdAt: timestamp,
            updatedAt: timestamp,
          };
          await db.academicYears.add(year);

          const plan: ActionPlan = {
            id: planId,
            academicYearId: yearId,
            copiedFromPlanId: sourcePlan?.id ?? null,
            typeTargets: sourcePlan
              ? { ...sourcePlan.typeTargets }
              : emptyTypeTargets(),
            notes: sourcePlan?.notes ?? '',
            createdAt: timestamp,
            updatedAt: timestamp,
          };
          await db.actionPlans.add(plan);

          if (sourceDefinitions.length > 0) {
            const copies: ActivityDefinition[] = sourceDefinitions.map(
              (definition, index) => ({
                ...clonedDefinitionSource(definition),
                id: newId(),
                actionPlanId: planId,
                sortOrder: definition.sortOrder ?? index,
                createdAt: timestamp,
                updatedAt: timestamp,
              }),
            );
            await db.activityDefinitions.bulkAdd(copies);
          }

          return { year, plan };
        },
      );
    },

    async updateAcademicYear(
      id: string,
      input: AcademicYearInput,
    ): Promise<AcademicYear> {
      const parsed = academicYearInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ActionPlanRepositoryError(
          'invalid-input',
          'Check the academic-year fields and try again.',
        );
      }

      return db.transaction('rw', db.academicYears, async () => {
        const year = await readYear(id);
        if (year.status !== 'active') {
          throw new ActionPlanRepositoryError(
            'archived-year',
            'Archived academic years are read-only. Reopen the year for correction first.',
          );
        }
        await ensureUniqueLabel(parsed.data.label, id);

        const updated: AcademicYear = {
          ...year,
          label: parsed.data.label,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          updatedAt: now(),
        };
        await db.academicYears.put(updated);
        return updated;
      });
    },

    async archiveAcademicYear(id: string): Promise<AcademicYear> {
      return db.transaction('rw', db.academicYears, async () => {
        const year = await readYear(id);
        if (year.status === 'archived') return year;
        const timestamp = now();
        const archived: AcademicYear = {
          ...year,
          status: 'archived',
          archivedAt: timestamp,
          updatedAt: timestamp,
        };
        await db.academicYears.put(archived);
        return archived;
      });
    },

    async reopenAcademicYear(
      id: string,
      reason: string,
    ): Promise<AcademicYear> {
      const trimmedReason = reason.trim();
      if (!trimmedReason || trimmedReason.length > 300) {
        throw new ActionPlanRepositoryError(
          'invalid-input',
          'Enter a correction reason of 300 characters or fewer.',
        );
      }

      return db.transaction('rw', db.academicYears, async () => {
        const year = await readYear(id);
        if (year.status === 'active') return year;

        const timestamp = now();
        await db.academicYears
          .where('status')
          .equals('active')
          .modify((activeYear) => {
            activeYear.status = 'archived';
            activeYear.archivedAt = timestamp;
            activeYear.updatedAt = timestamp;
          });

        const { archivedAt: _archivedAt, ...rest } = year;
        const reopened: AcademicYear = {
          ...rest,
          status: 'active',
          correctionReason: trimmedReason,
          correctedAt: timestamp,
          updatedAt: timestamp,
        };
        await db.academicYears.put(reopened);
        return reopened;
      });
    },

    async updateTypeTargets(
      planId: string,
      targets: TypeTargets,
    ): Promise<ActionPlan> {
      const parsed = typeTargetsSchema.safeParse(targets);
      if (!parsed.success) {
        throw new ActionPlanRepositoryError(
          'invalid-input',
          'Targets must be non-negative whole minutes.',
        );
      }

      return db.transaction(
        'rw',
        db.actionPlans,
        db.academicYears,
        async () => {
          const plan = await assertPlanEditable(planId);
          const updated: ActionPlan = {
            ...plan,
            typeTargets: parsed.data,
            updatedAt: now(),
          };
          await db.actionPlans.put(updated);
          return updated;
        },
      );
    },

    async addCustomDefinition(
      planId: string,
      input: CustomDefinitionInput,
    ): Promise<ActivityDefinition> {
      const parsed = customDefinitionInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ActionPlanRepositoryError(
          'invalid-input',
          'Check the custom activity fields and try again.',
        );
      }

      return db.transaction(
        'rw',
        db.actionPlans,
        db.academicYears,
        db.activityDefinitions,
        async () => {
          await assertPlanEditable(planId);
          const existing = await db.activityDefinitions
            .where('actionPlanId')
            .equals(planId)
            .toArray();
          const maxSortOrder = existing.reduce(
            (max, definition) => Math.max(max, definition.sortOrder),
            0,
          );
          const timestamp = now();
          const definition: ActivityDefinition = {
            id: newId(),
            actionPlanId: planId,
            source: 'custom',
            prescribedKey: null,
            activityType: parsed.data.activityType,
            name: parsed.data.name,
            description: parsed.data.description,
            targetMinutes: parsed.data.targetMinutes,
            sortOrder: maxSortOrder + 1,
            locked: false,
            createdAt: timestamp,
            updatedAt: timestamp,
          };
          await db.activityDefinitions.add(definition);
          return definition;
        },
      );
    },

    async updateCustomDefinition(
      id: string,
      input: CustomDefinitionInput,
    ): Promise<ActivityDefinition> {
      const parsed = customDefinitionInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ActionPlanRepositoryError(
          'invalid-input',
          'Check the custom activity fields and try again.',
        );
      }

      return db.transaction(
        'rw',
        db.actionPlans,
        db.academicYears,
        db.activityDefinitions,
        async () => {
          const existing = await readDefinition(id);
          if (existing.source !== 'custom' || existing.locked) {
            throw new ActionPlanRepositoryError(
              'prescribed-locked',
              'Prescribed definitions are read-only and cannot be edited.',
            );
          }
          await assertPlanEditable(existing.actionPlanId);

          const updated: ActivityDefinition = {
            ...existing,
            name: parsed.data.name,
            activityType: parsed.data.activityType,
            description: parsed.data.description,
            targetMinutes: parsed.data.targetMinutes,
            updatedAt: now(),
          };
          await db.activityDefinitions.put(updated);
          return updated;
        },
      );
    },

    async deleteCustomDefinition(id: string): Promise<void> {
      await db.transaction(
        'rw',
        db.actionPlans,
        db.academicYears,
        db.activityDefinitions,
        db.activities,
        async () => {
          const existing = await readDefinition(id);
          if (existing.source !== 'custom' || existing.locked) {
            throw new ActionPlanRepositoryError(
              'prescribed-locked',
              'Prescribed definitions are read-only and cannot be deleted.',
            );
          }
          await assertPlanEditable(existing.actionPlanId);
          // M3: a custom plan line that already has recorded activities cannot be
          // deleted; its history stays attached to the activity register.
          const usedByActivities = await db.activities
            .where('definitionId')
            .equals(id)
            .count();
          if (usedByActivities > 0) {
            throw new ActionPlanRepositoryError(
              'definition-in-use',
              'Custom activities with recorded sessions cannot be deleted. Archive or correct the linked activity instead.',
            );
          }
          await db.activityDefinitions.delete(id);
        },
      );
    },

    async importPrescribedDefinitions(
      planId: string,
      jsonText: string,
    ): Promise<ImportPrescribedResult> {
      let raw: unknown;
      try {
        raw = JSON.parse(jsonText);
      } catch {
        throw new ActionPlanRepositoryError(
          'invalid-import',
          'The prescribed-definition import is not valid JSON.',
        );
      }

      const parsed = prescribedDefinitionImportSchema.safeParse(raw);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        const detail = first ? ` ${first.message}` : '';
        throw new ActionPlanRepositoryError(
          'invalid-import',
          `The prescribed-definition import is invalid.${detail}`,
        );
      }

      return db.transaction(
        'rw',
        db.actionPlans,
        db.academicYears,
        db.activityDefinitions,
        async () => {
          await assertPlanEditable(planId);
          const existing = await db.activityDefinitions
            .where('actionPlanId')
            .equals(planId)
            .toArray();
          const existingKeys = new Set(
            existing
              .map((definition) => definition.prescribedKey)
              .filter((key): key is string => Boolean(key))
              .map((key) => key.toLowerCase()),
          );
          const maxSortOrder = existing.reduce(
            (max, definition) => Math.max(max, definition.sortOrder),
            0,
          );

          const timestamp = now();
          const additions: ActivityDefinition[] = [];
          let skipped = 0;

          parsed.data.definitions.forEach((definition, index) => {
            const key = definition.key.toLowerCase();
            if (existingKeys.has(key)) {
              skipped += 1;
              return;
            }
            existingKeys.add(key);
            additions.push({
              id: newId(),
              actionPlanId: planId,
              source: 'prescribed',
              prescribedKey: key,
              activityType: definition.activityType,
              name: definition.name,
              description: definition.description ?? '',
              targetMinutes:
                definition.targetHours === undefined
                  ? null
                  : hoursNumberToMinutes(definition.targetHours),
              sortOrder: maxSortOrder + index + 1,
              locked: definitionLockedFor('prescribed'),
              createdAt: timestamp,
              updatedAt: timestamp,
            });
          });

          if (additions.length > 0) {
            await db.activityDefinitions.bulkAdd(additions);
          }
          return { inserted: additions.length, skipped };
        },
      );
    },
  };
}
