/**
 * Versioned IndexedDB foundation.
 *
 * Schema versions are append-only. Never remove or rewrite a released version:
 * add a new `version(n)` block with an explicit upgrade path instead. Every
 * domain table belongs here, never in localStorage.
 */
import Dexie, { type Table } from 'dexie';
import type {
  AcademicYear,
  ActionPlan,
  ActivityDefinition,
} from '../domain/action-plan';
import type { Activity, ActivitySession } from '../domain/activity';
import type { UnitProfile } from '../domain/settings';

export const DATABASE_NAME = 'nss-officer-desk';
export const CURRENT_SCHEMA_VERSION = 4;

export interface MetaRow {
  key: string;
  value: string;
  updatedAt: string;
}

export class NssDatabase extends Dexie {
  declare settings: Table<UnitProfile, string>;
  declare meta: Table<MetaRow, string>;
  declare academicYears: Table<AcademicYear, string>;
  declare actionPlans: Table<ActionPlan, string>;
  declare activityDefinitions: Table<ActivityDefinition, string>;
  declare activities: Table<Activity, string>;
  declare activitySessions: Table<ActivitySession, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name);

    // v1 - the first local-first foundation: one unit profile row.
    this.version(1).stores({
      settings: 'id',
    });

    // v2 - add schema metadata and an updatedAt index for future diagnostics.
    this.version(2)
      .stores({
        settings: 'id, updatedAt',
        meta: 'key',
      })
      .upgrade(async (transaction) => {
        await transaction.table<MetaRow>('meta').put({
          key: 'schemaVersion',
          value: '2',
          updatedAt: new Date().toISOString(),
        });
      });

    // v3 - academic years, one action plan per year, and plan definitions.
    this.version(3)
      .stores({
        settings: 'id, updatedAt',
        meta: 'key',
        academicYears: 'id, status, startDate, endDate, label',
        actionPlans: 'id, &academicYearId, copiedFromPlanId',
        activityDefinitions:
          'id, actionPlanId, activityType, source, prescribedKey, [actionPlanId+prescribedKey], sortOrder',
      })
      .upgrade(async (transaction) => {
        await transaction.table<MetaRow>('meta').put({
          key: 'schemaVersion',
          value: '3',
          updatedAt: new Date().toISOString(),
        });
      });

    // v4 - recorded activities (main events and subactivities) and their dated
    // sessions. Activities may only exist under an editable academic year.
    this.version(4)
      .stores({
        settings: 'id, updatedAt',
        meta: 'key',
        academicYears: 'id, status, startDate, endDate, label',
        actionPlans: 'id, &academicYearId, copiedFromPlanId',
        activityDefinitions:
          'id, actionPlanId, activityType, source, prescribedKey, [actionPlanId+prescribedKey], sortOrder',
        activities:
          'id, actionPlanId, [actionPlanId+parentActivityId], parentActivityId, definitionId, activityType, status, source, prescribedKey, sortOrder',
        activitySessions: 'id, activityId, date',
      })
      .upgrade(async (transaction) => {
        await transaction.table<MetaRow>('meta').put({
          key: 'schemaVersion',
          value: '4',
          updatedAt: new Date().toISOString(),
        });
      });

    this.on('populate', (transaction) => {
      void transaction.table<MetaRow>('meta').put({
        key: 'schemaVersion',
        value: String(CURRENT_SCHEMA_VERSION),
        updatedAt: new Date().toISOString(),
      });
    });
  }
}

export function createDatabase(name: string = DATABASE_NAME): NssDatabase {
  return new NssDatabase(name);
}
