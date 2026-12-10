/**
 * Local full-backup snapshot operations.
 *
 * A backup reads every domain table from IndexedDB, validates the resulting
 * versioned JSON envelope and restores it. Nothing here talks to the network;
 * the file format is versioned JSON that a human or a future import flow can
 * audit.
 */
import type { Transaction } from 'dexie';
import type { UnitProfile } from '../domain/settings';
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  type BackupSnapshot,
} from '../domain/backup';
import type { AcademicYear, ActionPlan, ActivityDefinition } from '../domain/action-plan';
import type { Activity, ActivitySession } from '../domain/activity';
import type {
  ActivityAttendance,
  Meeting,
  MeetingAttendance,
} from '../domain/attendance';
import type { Student, StudentEnrollment } from '../domain/student';
import type {
  ExpenseCategory,
  FinancialTransaction,
  FundraiserDetail,
} from '../domain/finance';
import {
  backupFileSchema,
} from './schemas';
import { CURRENT_SCHEMA_VERSION, type NssDatabase } from './db';
import { findBackupIntegrityErrors } from '../domain/backup';

export type BackupRestoreMode = 'replace' | 'merge';

export class InvalidBackupFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidBackupFileError';
  }
}

export interface BackupRestoreSuccess {
  ok: true;
}

export interface BackupRestoreFailure {
  ok: false;
  message: string;
}

export type BackupRestoreResult = BackupRestoreSuccess | BackupRestoreFailure;

/** Read every persisted table into one versioned snapshot. */
export async function createBackupSnapshot(
  db: NssDatabase,
  exportedAt: string = new Date().toISOString(),
): Promise<BackupSnapshot> {
  // One read transaction keeps the snapshot internally consistent even if a
  // repository write happens while the officer is creating the backup.
  return db.transaction(
    'r',
    [
      db.settings,
      db.academicYears,
      db.actionPlans,
      db.activityDefinitions,
      db.activities,
      db.activitySessions,
      db.students,
      db.studentEnrollments,
      db.activityAttendance,
      db.meetings,
      db.meetingAttendance,
      db.expenseCategories,
      db.financialTransactions,
      db.fundraiserDetails,
    ],
    async () => {
      const [
        settings,
        academicYears,
        actionPlans,
        activityDefinitions,
        activities,
        activitySessions,
        students,
        studentEnrollments,
        activityAttendance,
        meetings,
        meetingAttendance,
        expenseCategories,
        financialTransactions,
        fundraiserDetails,
      ] = await Promise.all([
        db.settings.toArray(),
        db.academicYears.toArray(),
        db.actionPlans.toArray(),
        db.activityDefinitions.toArray(),
        db.activities.toArray(),
        db.activitySessions.toArray(),
        db.students.toArray(),
        db.studentEnrollments.toArray(),
        db.activityAttendance.toArray(),
        db.meetings.toArray(),
        db.meetingAttendance.toArray(),
        db.expenseCategories.toArray(),
        db.financialTransactions.toArray(),
        db.fundraiserDetails.toArray(),
      ]);

      return {
        app: BACKUP_APP_ID,
        version: BACKUP_FORMAT_VERSION,
        exportedAt,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        tables: {
          settings: settings as UnitProfile[],
          academicYears: academicYears as AcademicYear[],
          actionPlans: actionPlans as ActionPlan[],
          activityDefinitions: activityDefinitions as ActivityDefinition[],
          activities: activities as Activity[],
          activitySessions: activitySessions as ActivitySession[],
          students: students as Student[],
          studentEnrollments: studentEnrollments as StudentEnrollment[],
          activityAttendance: activityAttendance as ActivityAttendance[],
          meetings: meetings as Meeting[],
          meetingAttendance: meetingAttendance as MeetingAttendance[],
          expenseCategories: expenseCategories as ExpenseCategory[],
          financialTransactions: financialTransactions as FinancialTransaction[],
          fundraiserDetails: fundraiserDetails as FundraiserDetail[],
        },
      };
    },
  );
}

/** Parse, validate and shape-check a backup file before anything is restored. */
export async function readBackupSnapshot(
  text: string,
): Promise<BackupSnapshot> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new InvalidBackupFileError(
      'The backup file is not valid JSON. Nothing was changed.',
    );
  }

  const result = backupFileSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join('.');
    throw new InvalidBackupFileError(
      `The backup file was rejected${path ? ` at ${path}` : ''}: ${
        firstIssue?.message ?? 'the file does not match the expected format.'
      }`,
    );
  }

  const file = result.data;
  if (file.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new InvalidBackupFileError(
      'The backup was created by a newer app version. Update this app before restoring it. Nothing was changed.',
    );
  }
  const snapshot: BackupSnapshot = {
    app: BACKUP_APP_ID,
    version: BACKUP_FORMAT_VERSION,
    exportedAt: file.exportedAt,
    schemaVersion: file.schemaVersion,
    tables: {
      settings: file.tables.settings as UnitProfile[],
      academicYears: file.tables.academicYears as AcademicYear[],
      actionPlans: file.tables.actionPlans as ActionPlan[],
      activityDefinitions: file.tables.activityDefinitions as ActivityDefinition[],
      activities: file.tables.activities as Activity[],
      activitySessions: file.tables.activitySessions as ActivitySession[],
      students: file.tables.students as Student[],
      studentEnrollments: file.tables.studentEnrollments as StudentEnrollment[],
      activityAttendance: file.tables.activityAttendance as ActivityAttendance[],
      meetings: file.tables.meetings as Meeting[],
      meetingAttendance: file.tables.meetingAttendance as MeetingAttendance[],
      expenseCategories: file.tables.expenseCategories as ExpenseCategory[],
      financialTransactions: file.tables.financialTransactions as FinancialTransaction[],
      fundraiserDetails: file.tables.fundraiserDetails as FundraiserDetail[],
    },
  };
  return snapshot;
}

async function mergeTable<T>(
  tx: Transaction,
  tableName: string,
  rows: readonly T[],
): Promise<void> {
  const table = tx.table<T>(tableName);
  for (const row of rows) {
    const existing = await table.get((row as { id: string }).id);
    if (existing === undefined) {
      await table.put(row);
    }
  }
}

/**
 * Restore a validated snapshot in one transaction. Replace wipes the local
 * tables first; merge writes only rows whose primary key is not already stored,
 * so an existing officer record is never silently overwritten.
 */
export async function restoreBackup(
  db: NssDatabase,
  snapshot: BackupSnapshot,
  mode: BackupRestoreMode,
): Promise<BackupRestoreResult> {
  const parsed = backupFileSchema.safeParse(snapshot);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        'The backup could not be restored because one or more records do not match the expected format. Nothing was changed.',
    };
  }

  const integrityErrors = findBackupIntegrityErrors(snapshot);
  if (integrityErrors.length > 0) {
    return {
      ok: false,
      message: `The backup could not be restored because ${integrityErrors.length} record references are broken. Nothing was changed.`,
    };
  }

  try {
    await db.transaction(
      'rw',
      [
        db.settings,
        db.academicYears,
        db.actionPlans,
        db.activityDefinitions,
        db.activities,
        db.activitySessions,
        db.students,
        db.studentEnrollments,
        db.activityAttendance,
        db.meetings,
        db.meetingAttendance,
        db.expenseCategories,
        db.financialTransactions,
        db.fundraiserDetails,
      ],
      async (tx) => {
        if (mode === 'replace') {
          await tx.table<UnitProfile>('settings').clear();
          await tx.table<AcademicYear>('academicYears').clear();
          await tx.table<ActionPlan>('actionPlans').clear();
          await tx.table<ActivityDefinition>('activityDefinitions').clear();
          await tx.table<Activity>('activities').clear();
          await tx.table<ActivitySession>('activitySessions').clear();
          await tx.table<Student>('students').clear();
          await tx.table<StudentEnrollment>('studentEnrollments').clear();
          await tx.table<ActivityAttendance>('activityAttendance').clear();
          await tx.table<Meeting>('meetings').clear();
          await tx.table<MeetingAttendance>('meetingAttendance').clear();
          await tx.table<ExpenseCategory>('expenseCategories').clear();
          await tx.table<FinancialTransaction>('financialTransactions').clear();
          await tx.table<FundraiserDetail>('fundraiserDetails').clear();

          await tx.table<UnitProfile>('settings').bulkPut(snapshot.tables.settings);
          await tx.table<AcademicYear>('academicYears').bulkPut(snapshot.tables.academicYears);
          await tx.table<ActionPlan>('actionPlans').bulkPut(snapshot.tables.actionPlans);
          await tx.table<ActivityDefinition>('activityDefinitions').bulkPut(snapshot.tables.activityDefinitions);
          await tx.table<Activity>('activities').bulkPut(snapshot.tables.activities);
          await tx.table<ActivitySession>('activitySessions').bulkPut(snapshot.tables.activitySessions);
          await tx.table<Student>('students').bulkPut(snapshot.tables.students);
          await tx.table<StudentEnrollment>('studentEnrollments').bulkPut(snapshot.tables.studentEnrollments);
          await tx.table<ActivityAttendance>('activityAttendance').bulkPut(snapshot.tables.activityAttendance);
          await tx.table<Meeting>('meetings').bulkPut(snapshot.tables.meetings);
          await tx.table<MeetingAttendance>('meetingAttendance').bulkPut(snapshot.tables.meetingAttendance);
          await tx.table<ExpenseCategory>('expenseCategories').bulkPut(snapshot.tables.expenseCategories);
          await tx.table<FinancialTransaction>('financialTransactions').bulkPut(snapshot.tables.financialTransactions);
          await tx.table<FundraiserDetail>('fundraiserDetails').bulkPut(snapshot.tables.fundraiserDetails);
          return;
        }

        await mergeTable<UnitProfile>(tx, 'settings', snapshot.tables.settings);
        await mergeTable<AcademicYear>(tx, 'academicYears', snapshot.tables.academicYears);
        await mergeTable<ActionPlan>(tx, 'actionPlans', snapshot.tables.actionPlans);
        await mergeTable<ActivityDefinition>(tx, 'activityDefinitions', snapshot.tables.activityDefinitions);
        await mergeTable<Activity>(tx, 'activities', snapshot.tables.activities);
        await mergeTable<ActivitySession>(tx, 'activitySessions', snapshot.tables.activitySessions);
        await mergeTable<Student>(tx, 'students', snapshot.tables.students);
        await mergeTable<StudentEnrollment>(tx, 'studentEnrollments', snapshot.tables.studentEnrollments);
        await mergeTable<ActivityAttendance>(tx, 'activityAttendance', snapshot.tables.activityAttendance);
        await mergeTable<Meeting>(tx, 'meetings', snapshot.tables.meetings);
        await mergeTable<MeetingAttendance>(tx, 'meetingAttendance', snapshot.tables.meetingAttendance);
        await mergeTable<ExpenseCategory>(tx, 'expenseCategories', snapshot.tables.expenseCategories);
        await mergeTable<FinancialTransaction>(tx, 'financialTransactions', snapshot.tables.financialTransactions);
        await mergeTable<FundraiserDetail>(tx, 'fundraiserDetails', snapshot.tables.fundraiserDetails);
      },
    );

    return { ok: true };
  } catch {
    return {
      ok: false,
      message:
        'The backup could not be restored on this device. Nothing was changed. Check browser storage and try again.',
    };
  }
}
