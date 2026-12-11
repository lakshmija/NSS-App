import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type NssDatabase } from '../src/data/db';
import { createActionPlanRepository } from '../src/data/action-plan-repository';
import { createStudentRepository } from '../src/data/student-repository';
import {
  autoMapStudentImport,
  emptyStudentImportMapping,
  previewStudentImport,
} from '../src/domain/student-import';
import type { StudentInput } from '../src/domain/student';
import { parseImportDate } from '../src/shared/date';
import { parseCsvRows, rowsFromSheetData } from '../src/data/student-import-reader';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

function makeDatabase(): NssDatabase {
  const name = `nss-students-${crypto.randomUUID()}`;
  databaseNames.push(name);
  const db = createDatabase(name);
  openDatabases.push(db);
  return db;
}

afterEach(async () => {
  for (const db of openDatabases.splice(0)) db.close();
  for (const name of databaseNames.splice(0)) await Dexie.delete(name);
});

function studentInput(overrides: Partial<StudentInput> = {}): StudentInput {
  return {
    enrollmentNumber: overrides.enrollmentNumber ?? 'NSS-001',
    applicationNumber: overrides.applicationNumber ?? '',
    name: overrides.name ?? 'Anita Example',
    phone: overrides.phone ?? '',
    dateOfBirth: overrides.dateOfBirth ?? null,
    gender: overrides.gender ?? '',
    bloodType: overrides.bloodType ?? '',
    nssEnrollmentDate: overrides.nssEnrollmentDate ?? null,
  };
}

function enrollmentInput(academicYearId: string, batchLabel = 'Plus One') {
  return {
    academicYearId,
    batchLabel,
    grade: batchLabel === 'Plus One' ? '11' : '12',
    stream: 'Science',
    status: 'active' as const,
    startDate: null,
    endDate: null,
  };
}

async function fixture() {
  const db = makeDatabase();
  const plans = createActionPlanRepository(db);
  const { year } = await plans.createAcademicYear({
    label: '2026-27',
    startDate: '2026-06-01',
    endDate: '2027-05-31',
    copyFromYearId: null,
  });
  const students = createStudentRepository(db);
  return { db, plans, year, students };
}

describe('student repository', () => {
  it('creates a student with a year enrolment and rejects duplicates case-insensitively', async () => {
    const { year, students } = await fixture();
    const created = await students.createStudentWithEnrollment(
      studentInput(),
      enrollmentInput(year.id),
    );

    expect(created.student.normalizedEnrollmentNumber).toBe('NSS-001');
    expect(created.enrollment.academicYearId).toBe(year.id);

    await expect(
      students.createStudent(
        studentInput({ enrollmentNumber: '  nss-001 ', name: 'Another' }),
      ),
    ).rejects.toMatchObject({ code: 'duplicate-enrollment' });

    const other = await students.createStudentWithEnrollment(
      studentInput({ enrollmentNumber: 'NSS-002', name: 'Second Student' }),
      enrollmentInput(year.id),
    );
    await expect(
      students.updateStudent(
        other.student.id,
        studentInput({ enrollmentNumber: 'nss-001', name: 'Second Student' }),
      ),
    ).rejects.toMatchObject({ code: 'duplicate-enrollment' });
  });

  it('saves identity and enrolment together through the single edit path', async () => {
    const { year, students } = await fixture();
    const created = await students.createStudentWithEnrollment(
      studentInput(),
      enrollmentInput(year.id, 'Plus One'),
    );

    const updated = await students.updateStudentWithEnrollment(
      created.student.id,
      studentInput({ name: 'Anita Renamed', phone: '9812345678' }),
      created.enrollment.id,
      { ...enrollmentInput(year.id, 'Plus One'), grade: '12', stream: 'Commerce' },
    );
    expect(updated.student.name).toBe('Anita Renamed');
    expect(updated.enrollment?.grade).toBe('12');
    expect(updated.enrollment?.stream).toBe('Commerce');

    // Creating the year's enrolment for a student who has none yet.
    const bare = await students.createStudent(
      studentInput({ enrollmentNumber: 'NSS-009', name: 'Bare Student' }),
    );
    const enrolled = await students.updateStudentWithEnrollment(
      bare.id,
      studentInput({ enrollmentNumber: 'NSS-009', name: 'Bare Student' }),
      null,
      enrollmentInput(year.id, 'Plus Two'),
    );
    expect(enrolled.enrollment?.batchLabel).toBe('Plus Two');

    // A duplicate enrollment number rejects the whole combined save.
    await expect(
      students.updateStudentWithEnrollment(
        bare.id,
        studentInput({ enrollmentNumber: 'nss-001', name: 'Bare Student' }),
        enrolled.enrollment?.id ?? null,
        enrollmentInput(year.id, 'Plus Two'),
      ),
    ).rejects.toMatchObject({ code: 'duplicate-enrollment' });
    expect((await students.getStudent(bare.id)).enrollmentNumber).toBe('NSS-009');
  });

  it('keeps grade and batch history per academic year without rewriting earlier years', async () => {
    const { db, plans, year, students } = await fixture();
    const created = await students.createStudentWithEnrollment(
      studentInput(),
      enrollmentInput(year.id, 'Plus One'),
    );

    const { year: nextYear } = await plans.createAcademicYear({
      label: '2027-28',
      startDate: '2027-06-01',
      endDate: '2028-05-31',
      copyFromYearId: null,
    });
    await students.createEnrollment(
      created.student.id,
      enrollmentInput(nextYear.id, 'Plus Two'),
    );

    const enrollments = await students.listEnrollments();
    const firstYear = enrollments.find(
      (enrollment) => enrollment.academicYearId === year.id,
    );
    const secondYear = enrollments.find(
      (enrollment) => enrollment.academicYearId === nextYear.id,
    );

    expect(firstYear).toMatchObject({ batchLabel: 'Plus One', grade: '11' });
    expect(secondYear).toMatchObject({ batchLabel: 'Plus Two', grade: '12' });
    expect(await db.students.count()).toBe(1);
    await expect(
      students.createEnrollment(
        created.student.id,
        enrollmentInput(nextYear.id, 'Plus Two'),
      ),
    ).rejects.toMatchObject({ code: 'enrollment-exists' });
  });

  it('rejects enrolment writes to archived years but keeps student identity readable', async () => {
    const { plans, year, students } = await fixture();
    const created = await students.createStudentWithEnrollment(
      studentInput(),
      enrollmentInput(year.id),
    );
    await plans.archiveAcademicYear(year.id);

    await expect(
      students.createEnrollment(
        created.student.id,
        enrollmentInput(year.id),
      ),
    ).rejects.toMatchObject({ code: 'archived-year' });
    await expect(students.getStudent(created.student.id)).resolves.toMatchObject({
      name: 'Anita Example',
    });
  });

  it('completes a batch by changing only enrolment status and preserving identity', async () => {
    const { year, students } = await fixture();
    const created = await students.createStudentWithEnrollment(
      studentInput(),
      enrollmentInput(year.id, 'Plus One'),
    );

    const count = await students.completeBatch(
      year.id,
      'Plus One',
      year.endDate,
    );
    expect(count).toBe(1);

    const [enrollment] = await students.listEnrollments(year.id);
    expect(enrollment).toMatchObject({
      status: 'completed',
      endDate: year.endDate,
    });
    await expect(students.getStudent(created.student.id)).resolves.toMatchObject({
      enrollmentNumber: 'NSS-001',
      name: 'Anita Example',
    });
  });

  it('imports only ready rows, never overwrites an existing student and reports counts', async () => {
    const { year, students } = await fixture();
    await students.createStudentWithEnrollment(
      studentInput({ enrollmentNumber: 'NSS-001', name: 'Existing Student' }),
      enrollmentInput(year.id),
    );

    const result = await students.importStudents(year.id, [
      {
        rowNumber: 2,
        student: studentInput({
          enrollmentNumber: 'nss-001',
          name: 'Different Name',
        }),
        enrollment: enrollmentInput(year.id),
      },
      {
        rowNumber: 3,
        student: studentInput({
          enrollmentNumber: 'NSS-002',
          name: 'New Student',
        }),
        enrollment: enrollmentInput(year.id),
      },
      {
        rowNumber: 4,
        student: studentInput({
          enrollmentNumber: 'NSS-002',
          name: 'Duplicate In File',
        }),
        enrollment: enrollmentInput(year.id),
      },
    ]);

    expect(result).toMatchObject({ inserted: 1, skipped: 2, errored: 0 });
    const all = await students.listStudents();
    expect(all.map((student) => student.name).sort()).toEqual([
      'Existing Student',
      'New Student',
    ]);
    expect(await students.listEnrollments(year.id)).toHaveLength(2);
  });
});

describe('student import preview', () => {
  it('maps headers, flags existing students and reports ready rows', () => {
    const rows = [
      ['Register Number', 'Name', 'DOB', 'Batch'],
      ['NSS-010', 'Meera', '12/08/2009', 'Plus One'],
      ['NSS-001', 'Someone', '', 'Plus One'],
      ['', 'Missing number', '', 'Plus One'],
      ['NSS-011', 'Bad date', '31/02/2009', 'Plus One'],
    ];
    const mapping = autoMapStudentImport(rows[0]!);
    expect(mapping.enrollmentNumber).toBe(0);
    expect(mapping.name).toBe(1);
    expect(mapping.dateOfBirth).toBe(2);
    expect(mapping.batchLabel).toBe(3);

    const preview = previewStudentImport({
      rows,
      mapping,
      context: {
        academicYearId: 'year-1',
        defaultBatchLabel: 'Plus One',
        defaultGrade: '',
        defaultStream: '',
        existingStudents: [
          { normalizedEnrollmentNumber: 'NSS-001', name: 'Existing' },
        ],
      },
    });

    expect(preview).toMatchObject({
      total: 4,
      ready: 1,
      skipped: 1,
      errored: 2,
    });
    const ready = preview.rows.find((row) => row.status === 'ready');
    expect(ready?.student?.dateOfBirth).toBe('2009-08-12');
    expect(ready?.enrollment?.batchLabel).toBe('Plus One');
    expect(
      preview.rows.find((row) => row.status === 'skipped')?.message,
    ).toContain('Existing');
  });

  it('skips duplicate enrollment numbers within one file', () => {
    const rows = [
      ['enrollmentNumber', 'name'],
      ['NSS-020', 'First'],
      ['nss-020', 'Second'],
    ];
    const preview = previewStudentImport({
      rows,
      mapping: autoMapStudentImport(rows[0]!),
      context: {
        academicYearId: 'year-1',
        defaultBatchLabel: 'Plus One',
        defaultGrade: '',
        defaultStream: '',
        existingStudents: [],
      },
    });
    expect(preview.ready).toBe(1);
    expect(preview.skipped).toBe(1);
  });

  it('requires both enrollment number and name mappings', () => {
    const mapping = emptyStudentImportMapping();
    expect(mapping.enrollmentNumber).toBeNull();
    mapping.enrollmentNumber = 0;
    expect(mapping.name).toBeNull();
  });
});

describe('import file helpers', () => {
  it('parses quoted CSV and keeps CRLF and escaped quotes', () => {
    const rows = parseCsvRows(
      '\uFEFFenrollmentNumber,name\r\n"NSS-1","Doe, Jane"\r\nNSS-2,"She said ""hi"""\r\n',
    );
    expect(rows).toEqual([
      ['enrollmentNumber', 'name'],
      ['NSS-1', 'Doe, Jane'],
      ['NSS-2', 'She said "hi"'],
    ]);
  });

  it('converts spreadsheet Date cells without a timezone shift', () => {
    const rows = rowsFromSheetData([
      ['dateOfBirth'],
      [new Date(Date.UTC(2009, 7, 12))],
      [null],
    ]);
    expect(rows).toEqual([['dateOfBirth'], ['2009-08-12'], ['']]);
  });

  it('accepts ISO and day-first dates and rejects impossible dates', () => {
    expect(parseImportDate('2009-08-12')).toBe('2009-08-12');
    expect(parseImportDate('12/08/2009')).toBe('2009-08-12');
    expect(parseImportDate('12-08-2009')).toBe('2009-08-12');
    expect(parseImportDate('')).toBeNull();
    expect(parseImportDate('31/02/2009')).toBeUndefined();
  });
});

describe('schema v4 -> v5 migration', () => {
  it('adds the student and attendance tables while preserving recorded activities', async () => {
    const name = `nss-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);

    const legacy = new Dexie(name);
    legacy.version(4).stores({
      settings: 'id, updatedAt',
      meta: 'key',
      academicYears: 'id, status, startDate, endDate, label',
      actionPlans: 'id, &academicYearId, copiedFromPlanId',
      activityDefinitions:
        'id, actionPlanId, activityType, source, prescribedKey, [actionPlanId+prescribedKey], sortOrder',
      activities:
        'id, actionPlanId, [actionPlanId+parentActivityId], parentActivityId, definitionId, activityType, status, source, prescribedKey, sortOrder',
      activitySessions: 'id, activityId, date',
    });
    await legacy.open();
    await legacy.table('academicYears').add({
      id: 'year-1',
      label: '2026-27',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      status: 'active',
      reopenReason: null,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    });
    legacy.close();

    const db = createDatabase(name);
    openDatabases.push(db);
    expect(db.verno).toBe(7);
    expect(await db.academicYears.count()).toBe(1);
    expect(await db.students.count()).toBe(0);
    expect(await db.studentEnrollments.count()).toBe(0);
    expect(await db.activityAttendance.count()).toBe(0);
    expect(await db.meetings.count()).toBe(0);
    expect(await db.meetingAttendance.count()).toBe(0);
    await expect(db.meta.get('schemaVersion')).resolves.toMatchObject({
      value: '7',
    });
  });
});
