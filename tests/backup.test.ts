import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, CURRENT_SCHEMA_VERSION, type NssDatabase } from '../src/data/db';
import {
  createBackupSnapshot,
  readBackupSnapshot,
  restoreBackup,
  InvalidBackupFileError,
} from '../src/data/backup-repository';
import { BackupController } from '../src/features/backup/backup-controller';
import {
  BACKUP_FORMAT_VERSION,
  backupFileBaseName,
  countBackupRecords,
  emptyBackupSnapshot,
  findBackupIntegrityErrors,
  type BackupSnapshot,
} from '../src/domain/backup';
import { UNIT_PROFILE_ID, type UnitProfile } from '../src/domain/settings';
import type { ActivitySession } from '../src/domain/activity';
import type { ActivityAttendance } from '../src/domain/attendance';
import type { FinancialTransaction } from '../src/domain/finance';
import type { Student } from '../src/domain/student';
import { normalizeEnrollmentNumber } from '../src/domain/student';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

function makeDatabase(): NssDatabase {
  const name = `nss-backup-${crypto.randomUUID()}`;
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

const exportedAt = '2026-12-09T10:30:00.000Z';

function unitProfile(): UnitProfile {
  return {
    id: UNIT_PROFILE_ID,
    schoolName: 'Government Higher Secondary School',
    nssUnitNumber: 'Unit 42',
    programmeOfficerName: 'A. Officer',
    reportHeaderNote: '',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
}

function activitySession(activityId: string, overrides: Partial<ActivitySession> = {}): ActivitySession {
  return {
    id: 'session-1',
    activityId,
    date: '2026-09-10',
    minutes: 60,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
    ...overrides,
  };
}

function activityAttendance(sessionId: string, overrides: Partial<ActivityAttendance> = {}): ActivityAttendance {
  return {
    id: 'attendance-1',
    sessionId,
    studentId: 'student-1',
    status: 'present',
    recordedAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
    ...overrides,
  };
}

function student(id: string): Student {
  const enrollmentNumber = `NSS-${id.slice(-3)}`;
  return {
    id,
    enrollmentNumber,
    normalizedEnrollmentNumber: normalizeEnrollmentNumber(enrollmentNumber),
    applicationNumber: 'APP-1',
    name: 'Student Example',
    phone: '',
    dateOfBirth: null,
    gender: '',
    bloodType: '',
    nssEnrollmentDate: null,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
}

describe('backup snapshot domain rules', () => {
  it('starts from an empty snapshot with the versioned envelope', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);

    expect(snapshot.app).toBe('nss-officer-desk');
    expect(snapshot.version).toBe(BACKUP_FORMAT_VERSION);
    expect(snapshot.exportedAt).toBe(exportedAt);
    expect(snapshot.schemaVersion).toBe(6);
    expect(countBackupRecords(snapshot)).toEqual({
      settings: 0,
      academicYears: 0,
      actionPlans: 0,
      activityDefinitions: 0,
      activities: 0,
      activitySessions: 0,
      students: 0,
      studentEnrollments: 0,
      activityAttendance: 0,
      meetings: 0,
      meetingAttendance: 0,
      expenseCategories: 0,
      financialTransactions: 0,
      fundraiserDetails: 0,
    });
  });

  it('derives per-table counts from the snapshot tables', () => {
    const snapshot: BackupSnapshot = {
      ...emptyBackupSnapshot(6, exportedAt),
      tables: { ...emptyBackupSnapshot(6, exportedAt).tables, students: [student('student-1')] },
    };

    expect(countBackupRecords(snapshot).students).toBe(1);
  });

  it('builds a deterministic file name from the export instant', () => {
    expect(backupFileBaseName(exportedAt)).toBe('nss-officer-backup-2026-12-09');
  });

  it('accepts a consistent snapshot and reports no integrity errors', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.students.push(student('student-1'));
    snapshot.tables.academicYears.push({
      id: 'year-1',
      label: '2026-27',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      status: 'active',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.actionPlans.push({
      id: 'plan-1',
      academicYearId: 'year-1',
      copiedFromPlanId: null,
      typeTargets: { orientation: 0, community_service: 0, campus_activities: 0 },
      notes: '',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.activities.push({
      id: 'activity-1',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: 'Cleanup',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.activitySessions.push(activitySession('activity-1'));

    expect(findBackupIntegrityErrors(snapshot)).toEqual([]);
  });

  it('reports an action plan that references an unknown academic year', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.actionPlans.push({
      id: 'plan-1',
      academicYearId: 'year-missing',
      copiedFromPlanId: null,
      typeTargets: { orientation: 0, community_service: 0, campus_activities: 0 },
      notes: '',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });

    const errors = findBackupIntegrityErrors(snapshot);

    expect(errors.some((error) => error.includes('unknown academic year'))).toBe(
      true,
    );
  });

  it('reports duplicate record ids before restore could overwrite a row', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.students.push(student('student-1'));
    snapshot.tables.students.push(student('student-1'));

    const errors = findBackupIntegrityErrors(snapshot);

    expect(errors.some((error) => error.includes('duplicate record ids'))).toBe(
      true,
    );
  });

  it('reports duplicate enrollment numbers and active years as integrity errors', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    const firstStudent = student('student-1');
    snapshot.tables.students.push(firstStudent);
    snapshot.tables.students.push({
      ...student('student-2'),
      enrollmentNumber: firstStudent.enrollmentNumber,
      normalizedEnrollmentNumber: firstStudent.normalizedEnrollmentNumber,
    });
    snapshot.tables.academicYears.push(
      {
        id: 'year-1',
        label: '2026-27',
        startDate: '2026-06-01',
        endDate: '2027-05-31',
        status: 'active',
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
      {
        id: 'year-2',
        label: '2027-28',
        startDate: '2027-06-01',
        endDate: '2028-05-31',
        status: 'active',
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
    );

    const errors = findBackupIntegrityErrors(snapshot);

    expect(errors.some((error) => error.includes('duplicate enrollment'))).toBe(
      true,
    );
    expect(errors.some((error) => error.includes('active academic years'))).toBe(
      true,
    );
  });

  it('reports dangling session references as integrity errors', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.academicYears.push({
      id: 'year-1',
      label: '2026-27',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      status: 'active',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.actionPlans.push({
      id: 'plan-1',
      academicYearId: 'year-1',
      copiedFromPlanId: null,
      typeTargets: { orientation: 0, community_service: 0, campus_activities: 0 },
      notes: '',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.activities.push({
      id: 'activity-1',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: 'Cleanup',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.activitySessions.push(activitySession('activity-missing'));

    const errors = findBackupIntegrityErrors(snapshot);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('unknown activity');
  });

  it('reports attendance that targets a main activity session', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.students.push(student('student-1'));
    snapshot.tables.academicYears.push({
      id: 'year-1',
      label: '2026-27',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      status: 'active',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.actionPlans.push({
      id: 'plan-1',
      academicYearId: 'year-1',
      copiedFromPlanId: null,
      typeTargets: { orientation: 0, community_service: 0, campus_activities: 0 },
      notes: '',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.activities.push({
      id: 'activity-main',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: 'Cleanup',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    snapshot.tables.activitySessions.push(activitySession('activity-main'));
    snapshot.tables.activityAttendance.push(activityAttendance('session-1'));

    const errors = findBackupIntegrityErrors(snapshot);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('main activity session');
  });

  it('reports financial correction rows that reference unknown originals', () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.financialTransactions.push({
      id: 'txn-1',
      academicYearId: 'year-1',
      direction: 'incoming',
      amountPaise: 500_000,
      transactionDate: '2026-09-01',
      fundingCategory: 'general',
      expenseCategoryId: null,
      activityId: null,
      description: 'Donation',
      referenceNumber: 'REF-1',
      counterparty: 'Donor',
      paymentMode: 'Cash',
      notes: '',
      kind: 'reversal',
      reversesTransactionId: 'txn-missing',
      replacementForTransactionId: null,
      correctionReason: 'Duplicate entry',
      correctionDate: '2026-09-20',
      correctionReference: 'CORR-1',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    } as FinancialTransaction);

    snapshot.tables.academicYears.push({
      id: 'year-1',
      label: '2026-27',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      status: 'active',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });

    const errors = findBackupIntegrityErrors(snapshot);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('unknown original transaction');
  });
});

describe('backup file validation', () => {
  it('accepts a snapshot produced by this app', async () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);

    await expect(readBackupSnapshot(JSON.stringify(snapshot))).resolves.toEqual(snapshot);
  });

  it('rejects invalid JSON with a visible validation error', async () => {
    await expect(readBackupSnapshot('{not-json')).rejects.toBeInstanceOf(
      InvalidBackupFileError,
    );
  });

  it('rejects a backup from a different app or format version', async () => {
    const snapshot = emptyBackupSnapshot(6, exportedAt);

    await expect(
      readBackupSnapshot(JSON.stringify({ ...snapshot, version: 2 })),
    ).rejects.toBeInstanceOf(InvalidBackupFileError);

    await expect(
      readBackupSnapshot(JSON.stringify({ ...snapshot, app: 'some-other-app' })),
    ).rejects.toBeInstanceOf(InvalidBackupFileError);
  });

  it('rejects a backup created by a newer database schema', async () => {
    const snapshot = emptyBackupSnapshot(CURRENT_SCHEMA_VERSION + 1, exportedAt);

    await expect(
      readBackupSnapshot(JSON.stringify(snapshot)),
    ).rejects.toBeInstanceOf(InvalidBackupFileError);
  });
});

describe('backup snapshot creation and restore', () => {
  it('creates a snapshot from the local database tables', async () => {
    const db = makeDatabase();
    await db.settings.put(unitProfile());
    await db.students.put(student('student-1'));

    const snapshot = await createBackupSnapshot(db);

    expect(snapshot.app).toBe('nss-officer-desk');
    expect(snapshot.version).toBe(BACKUP_FORMAT_VERSION);
    expect(snapshot.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(snapshot.tables.settings).toHaveLength(1);
    expect(snapshot.tables.students).toHaveLength(1);
  });

  it('replace wipes existing local rows before writing the snapshot', async () => {
    const db = makeDatabase();
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.students.push(student('student-1'));

    await db.students.put(student('student-1'));
    await db.students.put(student('student-2'));

    const result = await restoreBackup(db, snapshot, 'replace');

    expect(result.ok).toBe(true);
    await expect(db.students.toArray()).resolves.toHaveLength(1);
  });

  it('merge adds missing records and never overwrites existing ones', async () => {
    const db = makeDatabase();
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.students.push(student('student-1'));

    await db.students.put(student('student-1'));
    await db.students.put(student('student-2'));

    const result = await restoreBackup(db, snapshot, 'merge');

    expect(result.ok).toBe(true);
    const students = await db.students.toArray();
    expect(students).toHaveLength(2);
    expect(students.map((row) => row.id)).toContain('student-2');
  });

  it('refuses to restore a snapshot with broken record references', async () => {
    const db = makeDatabase();
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.activitySessions.push(activitySession('activity-missing'));

    const result = await restoreBackup(db, snapshot, 'replace');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('broken');
    }
  });

  it('refuses to restore rows that do not match the current record schema', async () => {
    const db = makeDatabase();
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    await db.students.put(student('student-1'));
    snapshot.tables.students.push({ id: 'incomplete' } as unknown as Student);

    const result = await restoreBackup(db, snapshot, 'replace');

    expect(result.ok).toBe(false);
    await expect(db.students.toArray()).resolves.toHaveLength(1);
  });

  it('rolls back a merge that conflicts with a local unique value', async () => {
    const db = makeDatabase();
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    const localStudent = student('student-1');
    snapshot.tables.students.push({
      ...student('student-2'),
      enrollmentNumber: localStudent.enrollmentNumber,
      normalizedEnrollmentNumber: localStudent.normalizedEnrollmentNumber,
    });
    await db.students.put(localStudent);

    const result = await restoreBackup(db, snapshot, 'merge');

    expect(result.ok).toBe(false);
    const students = await db.students.toArray();
    expect(students).toHaveLength(1);
    expect(students[0]?.id).toBe('student-1');
  });
});

describe('backup controller preview flow', () => {
  it('previews a valid file, then cancellation clears the preview', async () => {
    const db = makeDatabase();
    const controller = new BackupController(db);
    const snapshot = emptyBackupSnapshot(6, exportedAt);
    snapshot.tables.students.push(student('student-1'));

    const result = await controller.acceptBackupFile(
      new File([JSON.stringify(snapshot)], 'backup.json', {
        type: 'application/json',
      }),
    );

    expect(result.ok).toBe(true);
    expect(controller.view().preview?.counts.students).toBe(1);
    expect(controller.view().status?.tone).toBe('info');

    controller.cancelPreview();

    expect(controller.view().preview).toBeNull();
    expect(controller.view().status).toBeNull();
  });

  it('clears an earlier preview when a later file is invalid', async () => {
    const db = makeDatabase();
    const controller = new BackupController(db);
    const snapshot = emptyBackupSnapshot(6, exportedAt);

    await controller.acceptBackupFile(
      new File([JSON.stringify(snapshot)], 'backup.json', {
        type: 'application/json',
      }),
    );
    const result = await controller.acceptBackupFile(
      new File(['{not-json'], 'broken.json', { type: 'application/json' }),
    );

    expect(result.ok).toBe(false);
    expect(controller.view().preview).toBeNull();
    expect(controller.view().status?.tone).toBe('error');
  });

  it('refuses to restore before a file has been previewed', async () => {
    const db = makeDatabase();
    const controller = new BackupController(db);

    const result = await controller.confirmRestore('replace');

    expect(result.ok).toBe(false);
    expect(controller.view().preview).toBeNull();
  });
});
