/**
 * Versioned full-backup snapshot model.
 *
 * A backup file is a versioned JSON document that contains every domain table
 * plus the current database schema version, produced by reading the local
 * IndexedDB database. This module is pure: no DOM, Lit, Dexie or browser
 * imports. Repositories parse and persist snapshots, and the integrity rules
 * below decide whether a snapshot may be restored.
 */
import type { UnitProfile } from './settings';
import type { AcademicYear, ActionPlan, ActivityDefinition } from './action-plan';
import type { Activity, ActivitySession } from './activity';
import type {
  ActivityAttendance,
  Meeting,
  MeetingAttendance,
} from './attendance';
import type { Student, StudentEnrollment } from './student';
import type {
  ExpenseCategory,
  FinancialTransaction,
  FundraiserDetail,
} from './finance';

/** Identifies this app inside the versioned backup format. */
export const BACKUP_APP_ID = 'nss-officer-desk';

/** Backup format version; bump only with a new migration and documentation. */
export const BACKUP_FORMAT_VERSION = 1;

export interface BackupSnapshot {
  app: typeof BACKUP_APP_ID;
  version: number;
  /** ISO-8601 instant of when the snapshot was produced. */
  exportedAt: string;
  /** Dexie schema version the snapshot was read from. */
  schemaVersion: number;
  tables: {
    settings: UnitProfile[];
    academicYears: AcademicYear[];
    actionPlans: ActionPlan[];
    activityDefinitions: ActivityDefinition[];
    activities: Activity[];
    activitySessions: ActivitySession[];
    students: Student[];
    studentEnrollments: StudentEnrollment[];
    activityAttendance: ActivityAttendance[];
    meetings: Meeting[];
    meetingAttendance: MeetingAttendance[];
    expenseCategories: ExpenseCategory[];
    financialTransactions: FinancialTransaction[];
    fundraiserDetails: FundraiserDetail[];
  };
}

/** Start from an empty snapshot; used for previews and default backups. */
export function emptyBackupSnapshot(
  schemaVersion: number,
  exportedAt: string = new Date().toISOString(),
): BackupSnapshot {
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_FORMAT_VERSION,
    exportedAt,
    schemaVersion,
    tables: {
      settings: [],
      academicYears: [],
      actionPlans: [],
      activityDefinitions: [],
      activities: [],
      activitySessions: [],
      students: [],
      studentEnrollments: [],
      activityAttendance: [],
      meetings: [],
      meetingAttendance: [],
      expenseCategories: [],
      financialTransactions: [],
      fundraiserDetails: [],
    },
  };
}

/** Stable order used for the restore preview and future import summaries. */
export const BACKUP_TABLE_ORDER: readonly string[] = [
  'settings',
  'academicYears',
  'actionPlans',
  'activityDefinitions',
  'activities',
  'activitySessions',
  'students',
  'studentEnrollments',
  'activityAttendance',
  'meetings',
  'meetingAttendance',
  'expenseCategories',
  'financialTransactions',
  'fundraiserDetails',
];

/** Human labels for the backup preview counts. */
export const BACKUP_TABLE_LABELS: Record<string, string> = {
  settings: 'Unit profile',
  academicYears: 'Academic years',
  actionPlans: 'Action plans',
  activityDefinitions: 'Activity definitions',
  activities: 'Activities',
  activitySessions: 'Activity sessions',
  students: 'Students',
  studentEnrollments: 'Student enrolments',
  activityAttendance: 'Activity attendance',
  meetings: 'Meetings',
  meetingAttendance: 'Meeting attendance',
  expenseCategories: 'Expense categories',
  financialTransactions: 'Financial transactions',
  fundraiserDetails: 'Fundraiser details',
};

/** Deterministic, filesystem-safe backup file base name. */
export function backupFileBaseName(exportedAt: string): string {
  const date = exportedAt.slice(0, 10);
  return `nss-officer-backup-${date}`;
}

function findDuplicateValues(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates];
}

function checkDuplicateIds(
  errors: string[],
  label: string,
  rows: readonly { id: string }[],
): void {
  const duplicates = findDuplicateValues(rows.map((row) => row.id));
  if (duplicates.length > 0) {
    errors.push(
      `The ${label} table contains duplicate record ids (${duplicates.join(', ')}); each row must be unique.`,
    );
  }
}

/** Record counts per backup table; used by the restore preview. */
export function countBackupRecords(
  snapshot: BackupSnapshot,
): Record<string, number> {
  const tables: Record<string, number> = {};
  for (const key of BACKUP_TABLE_ORDER) {
    tables[key] = snapshot.tables[key as keyof BackupSnapshot['tables']].length;
  }
  return tables;
}

/**
 * Referential-integrity checks over a validated snapshot. An empty list means
 * the snapshot is internally consistent and may be restored.
 */
export function findBackupIntegrityErrors(
  snapshot: BackupSnapshot,
): string[] {
  const errors: string[] = [];
  const tables = snapshot.tables;

  const academicYearIds = new Set(
    tables.academicYears.map((year) => year.id),
  );
  const activityIds = new Set(tables.activities.map((activity) => activity.id));
  const sessionIds = new Set(tables.activitySessions.map((s) => s.id));
  const activityPlanIds = new Set(tables.actionPlans.map((p) => p.id));
  const studentIds = new Set(tables.students.map((s) => s.id));
  const activityDefinitionIds = new Set(
    tables.activityDefinitions.map((d) => d.id),
  );
  const meetingIds = new Set(tables.meetings.map((m) => m.id));
  const expenseCategoryIds = new Set(
    tables.expenseCategories.map((c) => c.id),
  );
  const transactionIds = new Set(
    tables.financialTransactions.map((t) => t.id),
  );

  checkDuplicateIds(errors, 'unit profile', tables.settings);
  checkDuplicateIds(errors, 'academic year', tables.academicYears);
  checkDuplicateIds(errors, 'action plan', tables.actionPlans);
  checkDuplicateIds(errors, 'activity definition', tables.activityDefinitions);
  checkDuplicateIds(errors, 'activity', tables.activities);
  checkDuplicateIds(errors, 'activity session', tables.activitySessions);
  checkDuplicateIds(errors, 'student', tables.students);
  checkDuplicateIds(errors, 'student enrolment', tables.studentEnrollments);
  checkDuplicateIds(errors, 'activity attendance', tables.activityAttendance);
  checkDuplicateIds(errors, 'meeting', tables.meetings);
  checkDuplicateIds(errors, 'meeting attendance', tables.meetingAttendance);
  checkDuplicateIds(errors, 'expense category', tables.expenseCategories);
  checkDuplicateIds(errors, 'financial transaction', tables.financialTransactions);
  checkDuplicateIds(errors, 'fundraiser detail', tables.fundraiserDetails);

  const activeYears = tables.academicYears.filter(
    (year) => year.status === 'active',
  );
  if (activeYears.length > 1) {
    errors.push(
      `The backup contains ${activeYears.length} active academic years; exactly one year can be active.`,
    );
  }

  for (const plan of tables.actionPlans) {
    if (!academicYearIds.has(plan.academicYearId)) {
      errors.push(`Action plan ${plan.id} references an unknown academic year.`);
    }
  }
  const duplicatePlanYears = findDuplicateValues(
    tables.actionPlans.map((plan) => plan.academicYearId),
  );
  if (duplicatePlanYears.length > 0) {
    errors.push(
      'The backup contains more than one action plan for the same academic year.',
    );
  }
  for (const definition of tables.activityDefinitions) {
    if (!activityPlanIds.has(definition.actionPlanId)) {
      errors.push(
        `Activity definition ${definition.id} references an unknown action plan.`,
      );
    }
  }
  for (const activity of tables.activities) {
    if (!activityPlanIds.has(activity.actionPlanId)) {
      errors.push(
        `Activity ${activity.id} references an unknown action plan.`,
      );
    }
    if (activity.parentActivityId !== null) {
      const parent = tables.activities.find(
        (item) => item.id === activity.parentActivityId,
      );
      if (!parent) {
        errors.push(
          `Subactivity ${activity.id} references an unknown parent activity.`,
        );
      } else if (parent.parentActivityId !== null) {
        errors.push(
          `Subactivity ${activity.id} cannot have a subactivity of its own.`,
        );
      }
    }
    if (activity.definitionId !== null && !activityDefinitionIds.has(activity.definitionId)) {
      errors.push(
        `Activity ${activity.id} references an unknown activity definition.`,
      );
    }
  }
  for (const session of tables.activitySessions) {
    if (!activityIds.has(session.activityId)) {
      errors.push(`Session ${session.id} references an unknown activity.`);
    }
  }
  for (const attendance of tables.activityAttendance) {
    if (!sessionIds.has(attendance.sessionId)) {
      errors.push(
        `Attendance ${attendance.id} references an unknown session.`,
      );
    }
    const session = tables.activitySessions.find(
      (item) => item.id === attendance.sessionId,
    );
    const activity = session
      ? tables.activities.find((item) => item.id === session.activityId)
      : undefined;
    if (session && activity && activity.status === 'archived') {
      errors.push(
        `Attendance ${attendance.id} targets an archived activity session.`,
      );
    }
    if (!studentIds.has(attendance.studentId)) {
      errors.push(`Attendance ${attendance.id} references an unknown student.`);
    }
  }
  const duplicateEnrollments = findDuplicateValues(
    tables.studentEnrollments.map(
      (enrollment) => `${enrollment.studentId}:${enrollment.academicYearId}`,
    ),
  );
  if (duplicateEnrollments.length > 0) {
    errors.push(
      'The backup contains duplicate student enrolments for the same student and academic year.',
    );
  }
  for (const enrollment of tables.studentEnrollments) {
    if (!studentIds.has(enrollment.studentId)) {
      errors.push(
        `Enrollment ${enrollment.id} references an unknown student.`,
      );
    }
    if (!academicYearIds.has(enrollment.academicYearId)) {
      errors.push(
        `Enrollment ${enrollment.id} references an unknown academic year.`,
      );
    }
  }
  const duplicateStudentNumbers = findDuplicateValues(
    tables.students.map((student) => student.normalizedEnrollmentNumber),
  );
  if (duplicateStudentNumbers.length > 0) {
    errors.push(
      `The backup contains duplicate enrollment numbers (${duplicateStudentNumbers.join(', ')}).`,
    );
  }
  const duplicateSessionAttendance = findDuplicateValues(
    tables.activityAttendance.map(
      (attendance) => `${attendance.sessionId}:${attendance.studentId}`,
    ),
  );
  if (duplicateSessionAttendance.length > 0) {
    errors.push(
      'The backup contains duplicate attendance for the same session and student.',
    );
  }
  for (const meeting of tables.meetings) {
    if (!academicYearIds.has(meeting.academicYearId)) {
      errors.push(`Meeting ${meeting.id} references an unknown academic year.`);
    }
    if (meeting.linkedActivityId !== null && !activityIds.has(meeting.linkedActivityId)) {
      errors.push(`Meeting ${meeting.id} references an unknown linked activity.`);
    }
    if (meeting.linkedSessionId !== null && !sessionIds.has(meeting.linkedSessionId)) {
      errors.push(`Meeting ${meeting.id} references an unknown linked session.`);
    }
    if (
      meeting.linkedSessionId !== null &&
      meeting.linkedActivityId !== null &&
      !tables.activitySessions.some(
        (session) =>
          session.id === meeting.linkedSessionId &&
          session.activityId === meeting.linkedActivityId,
      )
    ) {
      errors.push(
        `Meeting ${meeting.id} links a session that does not belong to the chosen activity.`,
      );
    }
  }
  for (const attendance of tables.meetingAttendance) {
    if (!meetingIds.has(attendance.meetingId)) {
      errors.push(`Meeting attendance ${attendance.id} references an unknown meeting.`);
    }
    if (!studentIds.has(attendance.studentId)) {
      errors.push(
        `Meeting attendance ${attendance.id} references an unknown student.`,
      );
    }
  }
  const duplicateMeetingAttendance = findDuplicateValues(
    tables.meetingAttendance.map(
      (attendance) => `${attendance.meetingId}:${attendance.studentId}`,
    ),
  );
  if (duplicateMeetingAttendance.length > 0) {
    errors.push(
      'The backup contains duplicate attendance for the same meeting and student.',
    );
  }
  const duplicateExpenseNames = findDuplicateValues(
    tables.expenseCategories.map((category) => category.normalizedName),
  );
  if (duplicateExpenseNames.length > 0) {
    errors.push(
      `The backup contains duplicate expense-category names (${duplicateExpenseNames.join(', ')}).`,
    );
  }
  for (const transaction of tables.financialTransactions) {
    if (!academicYearIds.has(transaction.academicYearId)) {
      errors.push(
        `Financial transaction ${transaction.id} references an unknown academic year.`,
      );
    }
    if (transaction.activityId !== null && !activityIds.has(transaction.activityId)) {
      errors.push(
        `Financial transaction ${transaction.id} references an unknown activity.`,
      );
    }
    if (transaction.sessionId !== null) {
      if (!sessionIds.has(transaction.sessionId)) {
        errors.push(
          `Financial transaction ${transaction.id} references an unknown session.`,
        );
      } else {
        const session = tables.activitySessions.find(
          (item) => item.id === transaction.sessionId,
        );
        if (
          session &&
          transaction.activityId !== null &&
          session.activityId !== transaction.activityId
        ) {
          errors.push(
            `Financial transaction ${transaction.id} links a session from a different activity.`,
          );
        }
      }
    }
    if (transaction.kind !== 'standard') {
      if (transaction.reversesTransactionId !== null && !transactionIds.has(transaction.reversesTransactionId)) {
        errors.push(
          `Financial correction ${transaction.id} references an unknown original transaction.`,
        );
      }
      if (transaction.replacementForTransactionId !== null && !transactionIds.has(transaction.replacementForTransactionId)) {
        errors.push(
          `Financial replacement ${transaction.id} references an unknown original transaction.`,
        );
      }
    }
    if (
      transaction.expenseCategoryId !== null &&
      !expenseCategoryIds.has(transaction.expenseCategoryId)
    ) {
      errors.push(
        `Financial transaction ${transaction.id} references an unknown expense category.`,
      );
    }
  }
  const duplicateSessionFunds = findDuplicateValues(
    tables.financialTransactions
      .filter(
        (transaction) =>
          transaction.kind === 'standard' &&
          transaction.direction === 'incoming' &&
          transaction.sessionId !== null,
      )
      .map((transaction) => transaction.sessionId as string),
  );
  if (duplicateSessionFunds.length > 0) {
    errors.push(
      'The backup contains more than one fund-raised entry for the same session.',
    );
  }
  for (const detail of tables.fundraiserDetails) {
    if (!activityIds.has(detail.mainActivityId)) {
      errors.push(
        `Fundraiser detail ${detail.id} references an unknown main activity.`,
      );
    } else {
      const activity = tables.activities.find(
        (item) => item.id === detail.mainActivityId,
      );
      if (activity && activity.parentActivityId !== null) {
        errors.push(
          `Fundraiser detail ${detail.id} links a subactivity instead of a main activity.`,
        );
      }
    }
  }
  const duplicateFundraiserActivities = findDuplicateValues(
    tables.fundraiserDetails.map((detail) => detail.mainActivityId),
  );
  if (duplicateFundraiserActivities.length > 0) {
    errors.push(
      'The backup contains more than one fundraiser detail for the same main activity.',
    );
  }
  return errors;
}
