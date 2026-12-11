/**
 * Typed repository for stable student identities and year-specific enrolments.
 *
 * UI code never touches Dexie tables directly. The repository enforces:
 * - enrollment numbers are unique after trimming and case normalisation;
 * - one enrolment per (student, academic year);
 * - archived academic years reject enrolment writes;
 * - imports never overwrite an existing student, and report inserted / skipped /
 *   errored counts after one transactional commit;
 * - completing a batch changes enrolment status only, preserving the student,
 *   enrolment history, attendance and reports.
 */
import type { NssDatabase } from './db';
import {
  academicYearSchema,
  enrollmentInputSchema,
  studentEnrollmentSchema,
  studentInputSchema,
  studentSchema,
} from './schemas';
import {
  normalizeEnrollmentNumber,
  type EnrollmentInput,
  type Student,
  type StudentEnrollment,
  type StudentInput,
} from '../domain/student';

export type StudentErrorCode =
  | 'not-found'
  | 'invalid-input'
  | 'archived-year'
  | 'duplicate-enrollment'
  | 'enrollment-exists';

export class StudentRepositoryError extends Error {
  constructor(
    readonly code: StudentErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StudentRepositoryError';
  }
}

export interface StudentImportCommitRow {
  rowNumber: number;
  student: StudentInput;
  enrollment: EnrollmentInput;
}

export interface StudentImportCommitResult {
  inserted: number;
  skipped: number;
  errored: number;
  messages: string[];
}

export interface StudentRepository {
  listStudents(): Promise<Student[]>;
  listEnrollments(academicYearId?: string): Promise<StudentEnrollment[]>;
  getStudent(id: string): Promise<Student>;
  createStudent(input: StudentInput): Promise<Student>;
  createStudentWithEnrollment(
    student: StudentInput,
    enrollment: EnrollmentInput,
  ): Promise<{ student: Student; enrollment: StudentEnrollment }>;
  updateStudent(id: string, input: StudentInput): Promise<Student>;
  /**
   * Save identity and (optionally) the enrolment for one academic year in one
   * transaction, backing the single Edit action on a student card. Pass an
   * `enrollmentId` to update that enrolment, or `null` with an input to create
   * the year's enrolment; pass no enrolment input to leave enrolment untouched.
   */
  updateStudentWithEnrollment(
    id: string,
    studentInput: StudentInput,
    enrollmentId: string | null,
    enrollmentInput: EnrollmentInput | null,
  ): Promise<{ student: Student; enrollment: StudentEnrollment | null }>;
  createEnrollment(
    studentId: string,
    input: EnrollmentInput,
  ): Promise<StudentEnrollment>;
  updateEnrollment(
    id: string,
    input: EnrollmentInput,
  ): Promise<StudentEnrollment>;
  completeBatch(
    academicYearId: string,
    batchLabel: string,
    endDate?: string,
  ): Promise<number>;
  importStudents(
    academicYearId: string,
    rows: readonly StudentImportCommitRow[],
  ): Promise<StudentImportCommitResult>;
}

export interface StudentRepositoryOptions {
  now?: () => string;
  newId?: () => string;
}

function invalidStoredData(): StudentRepositoryError {
  return new StudentRepositoryError(
    'invalid-input',
    'Stored student data is unreadable. Nothing was changed.',
  );
}

function isConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'ConstraintError'
  );
}

export function createStudentRepository(
  db: NssDatabase,
  options: StudentRepositoryOptions = {},
): StudentRepository {
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => crypto.randomUUID());

  async function readStudent(id: string): Promise<Student> {
    const raw: unknown = await db.students.get(id);
    if (raw === undefined) {
      throw new StudentRepositoryError(
        'not-found',
        'That student no longer exists.',
      );
    }
    const parsed = studentSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readEnrollment(id: string): Promise<StudentEnrollment> {
    const raw: unknown = await db.studentEnrollments.get(id);
    if (raw === undefined) {
      throw new StudentRepositoryError(
        'not-found',
        'That enrolment no longer exists.',
      );
    }
    const parsed = studentEnrollmentSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function assertEditableYear(academicYearId: string): Promise<void> {
    const raw: unknown = await db.academicYears.get(academicYearId);
    if (raw === undefined) {
      throw new StudentRepositoryError(
        'not-found',
        'That academic year no longer exists.',
      );
    }
    const parsed = academicYearSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    if (parsed.data.status !== 'active') {
      throw new StudentRepositoryError(
        'archived-year',
        'Archived academic years are read-only. Reopen the year for correction first.',
      );
    }
  }

  async function assertEnrollmentNumberFree(
    normalized: string,
    exceptStudentId?: string,
  ): Promise<void> {
    const existing = await db.students
      .where('normalizedEnrollmentNumber')
      .equals(normalized)
      .first();
    if (existing !== undefined && existing.id !== exceptStudentId) {
      const parsed = studentSchema.safeParse(existing);
      if (!parsed.success) throw invalidStoredData();
      throw new StudentRepositoryError(
        'duplicate-enrollment',
        `Enrollment number ${parsed.data.enrollmentNumber} already belongs to ${parsed.data.name}. Enrollment numbers must be unique.`,
      );
    }
  }

  async function assertEnrollmentSlotFree(
    studentId: string,
    academicYearId: string,
    exceptEnrollmentId?: string,
  ): Promise<void> {
    const existing = await db.studentEnrollments
      .where('[studentId+academicYearId]')
      .equals([studentId, academicYearId])
      .first();
    if (existing !== undefined && existing.id !== exceptEnrollmentId) {
      throw new StudentRepositoryError(
        'enrollment-exists',
        'That student already has an enrolment for this academic year. Edit the existing enrolment instead.',
      );
    }
  }

  function makeEnrollment(
    studentId: string,
    fields: EnrollmentInput,
  ): StudentEnrollment {
    const timestamp = now();
    return {
      ...fields,
      id: newId(),
      studentId,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  function parseStudentInput(input: StudentInput) {
    const parsed = studentInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new StudentRepositoryError(
        'invalid-input',
        'Check the student fields and try again.',
      );
    }
    return parsed.data;
  }

  function parseEnrollmentInput(input: EnrollmentInput) {
    const parsed = enrollmentInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new StudentRepositoryError(
        'invalid-input',
        'Check the enrolment fields and try again.',
      );
    }
    return parsed.data;
  }

  return {
    async listStudents(): Promise<Student[]> {
      const rows: unknown[] = await db.students.toArray();
      return rows.map((row) => {
        const parsed = studentSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    async listEnrollments(
      academicYearId?: string,
    ): Promise<StudentEnrollment[]> {
      const rows: unknown[] = academicYearId
        ? await db.studentEnrollments
            .where('academicYearId')
            .equals(academicYearId)
            .toArray()
        : await db.studentEnrollments.toArray();
      return rows.map((row) => {
        const parsed = studentEnrollmentSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    getStudent(id: string): Promise<Student> {
      return readStudent(id);
    },

    async createStudent(input: StudentInput): Promise<Student> {
      const fields = parseStudentInput(input);
      const normalized = normalizeEnrollmentNumber(fields.enrollmentNumber);
      await assertEnrollmentNumberFree(normalized);
      const timestamp = now();
      const student: Student = {
        ...fields,
        id: newId(),
        normalizedEnrollmentNumber: normalized,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      try {
        await db.transaction('rw', db.students, async () => {
          await db.students.add(student);
        });
      } catch (error) {
        if (isConstraintError(error)) {
          throw new StudentRepositoryError(
            'duplicate-enrollment',
            'That enrollment number is already in use. Enrollment numbers must be unique.',
          );
        }
        throw error;
      }
      return student;
    },

    async createStudentWithEnrollment(
      studentInput: StudentInput,
      enrollmentInput: EnrollmentInput,
    ): Promise<{ student: Student; enrollment: StudentEnrollment }> {
      const fields = parseStudentInput(studentInput);
      const enrollmentFields = parseEnrollmentInput(enrollmentInput);
      await assertEditableYear(enrollmentFields.academicYearId);
      const normalized = normalizeEnrollmentNumber(fields.enrollmentNumber);
      await assertEnrollmentNumberFree(normalized);

      const timestamp = now();
      const student: Student = {
        ...fields,
        id: newId(),
        normalizedEnrollmentNumber: normalized,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const enrollment = makeEnrollment(student.id, enrollmentFields);

      try {
        return await db.transaction(
          'rw',
          db.students,
          db.studentEnrollments,
          async () => {
            await db.students.add(student);
            await db.studentEnrollments.add(enrollment);
            return { student, enrollment };
          },
        );
      } catch (error) {
        if (isConstraintError(error)) {
          throw new StudentRepositoryError(
            'duplicate-enrollment',
            'That enrollment number or student enrolment is already in use. Nothing was changed.',
          );
        }
        throw error;
      }
    },

    async updateStudent(id: string, input: StudentInput): Promise<Student> {
      const existing = await readStudent(id);
      const fields = parseStudentInput(input);
      const normalized = normalizeEnrollmentNumber(fields.enrollmentNumber);
      await assertEnrollmentNumberFree(normalized, id);
      const updated: Student = {
        ...existing,
        ...fields,
        normalizedEnrollmentNumber: normalized,
        updatedAt: now(),
      };
      try {
        await db.transaction('rw', db.students, async () => {
          await db.students.put(updated);
        });
      } catch (error) {
        if (isConstraintError(error)) {
          throw new StudentRepositoryError(
            'duplicate-enrollment',
            'That enrollment number is already in use. Enrollment numbers must be unique.',
          );
        }
        throw error;
      }
      return updated;
    },

    async updateStudentWithEnrollment(
      id: string,
      studentInput: StudentInput,
      enrollmentId: string | null,
      enrollmentInput: EnrollmentInput | null,
    ): Promise<{ student: Student; enrollment: StudentEnrollment | null }> {
      const existing = await readStudent(id);
      const fields = parseStudentInput(studentInput);
      const normalized = normalizeEnrollmentNumber(fields.enrollmentNumber);
      await assertEnrollmentNumberFree(normalized, id);
      const updatedStudent: Student = {
        ...existing,
        ...fields,
        normalizedEnrollmentNumber: normalized,
        updatedAt: now(),
      };

      let enrollmentFields: EnrollmentInput | null = null;
      let existingEnrollment: StudentEnrollment | null = null;
      if (enrollmentInput !== null) {
        enrollmentFields = parseEnrollmentInput(enrollmentInput);
        await assertEditableYear(enrollmentFields.academicYearId);
        if (enrollmentId !== null) {
          existingEnrollment = await readEnrollment(enrollmentId);
          if (
            existingEnrollment.studentId !== id ||
            existingEnrollment.academicYearId !== enrollmentFields.academicYearId
          ) {
            throw new StudentRepositoryError(
              'invalid-input',
              'That enrolment does not belong to this student and year. Nothing was changed.',
            );
          }
        } else {
          await assertEnrollmentSlotFree(id, enrollmentFields.academicYearId);
        }
      }

      try {
        return await db.transaction(
          'rw',
          db.students,
          db.studentEnrollments,
          async () => {
            await db.students.put(updatedStudent);
            let savedEnrollment: StudentEnrollment | null = existingEnrollment;
            if (enrollmentFields !== null) {
              savedEnrollment =
                existingEnrollment !== null
                  ? {
                      ...existingEnrollment,
                      ...enrollmentFields,
                      studentId: existingEnrollment.studentId,
                      updatedAt: now(),
                    }
                  : makeEnrollment(id, enrollmentFields);
              if (existingEnrollment !== null) {
                await db.studentEnrollments.put(savedEnrollment);
              } else {
                await db.studentEnrollments.add(savedEnrollment);
              }
            }
            return { student: updatedStudent, enrollment: savedEnrollment };
          },
        );
      } catch (error) {
        if (isConstraintError(error)) {
          throw new StudentRepositoryError(
            'duplicate-enrollment',
            'That enrollment number or student enrolment is already in use. Nothing was changed.',
          );
        }
        throw error;
      }
    },

    async createEnrollment(
      studentId: string,
      input: EnrollmentInput,
    ): Promise<StudentEnrollment> {
      const student = await readStudent(studentId);
      const fields = parseEnrollmentInput(input);
      await assertEditableYear(fields.academicYearId);
      await assertEnrollmentSlotFree(student.id, fields.academicYearId);
      const enrollment = makeEnrollment(student.id, fields);
      try {
        return await db.transaction('rw', db.studentEnrollments, async () => {
          await db.studentEnrollments.add(enrollment);
          return enrollment;
        });
      } catch (error) {
        if (isConstraintError(error)) {
          throw new StudentRepositoryError(
            'enrollment-exists',
            'That student already has an enrolment for this academic year.',
          );
        }
        throw error;
      }
    },

    async updateEnrollment(
      id: string,
      input: EnrollmentInput,
    ): Promise<StudentEnrollment> {
      const existing = await readEnrollment(id);
      const fields = parseEnrollmentInput(input);
      await assertEditableYear(fields.academicYearId);
      if (fields.academicYearId !== existing.academicYearId) {
        await assertEnrollmentSlotFree(
          existing.studentId,
          fields.academicYearId,
          id,
        );
      }
      const updated: StudentEnrollment = {
        ...existing,
        ...fields,
        studentId: existing.studentId,
        updatedAt: now(),
      };
      await db.transaction('rw', db.studentEnrollments, async () => {
        await db.studentEnrollments.put(updated);
      });
      return updated;
    },

    async completeBatch(
      academicYearId: string,
      batchLabel: string,
      endDate?: string,
    ): Promise<number> {
      const label = batchLabel.trim();
      if (!label) {
        throw new StudentRepositoryError(
          'invalid-input',
          'Choose a batch to complete.',
        );
      }
      await assertEditableYear(academicYearId);
      const timestamp = now();
      return db.transaction('rw', db.studentEnrollments, async () => {
        const rows = await db.studentEnrollments
          .where('[academicYearId+status]')
          .equals([academicYearId, 'active'])
          .toArray();
        const matching = rows.filter((row) => row.batchLabel === label);
        for (const row of matching) {
          await db.studentEnrollments.put({
            ...row,
            status: 'completed',
            endDate: row.endDate ?? endDate ?? null,
            updatedAt: timestamp,
          });
        }
        return matching.length;
      });
    },

    async importStudents(
      academicYearId: string,
      rows: readonly StudentImportCommitRow[],
    ): Promise<StudentImportCommitResult> {
      await assertEditableYear(academicYearId);
      const result: StudentImportCommitResult = {
        inserted: 0,
        skipped: 0,
        errored: 0,
        messages: [],
      };

      return db.transaction(
        'rw',
        db.students,
        db.studentEnrollments,
        async () => {
          const existingStudents = await db.students.toArray();
          const existingNumbers = new Map(
            existingStudents.map((student) => [
              student.normalizedEnrollmentNumber,
              student.name,
            ]),
          );
          const seenInFile = new Set<string>();

          for (const row of rows) {
            const studentFields = studentInputSchema.safeParse(row.student);
            const enrollmentFields = enrollmentInputSchema.safeParse(
              row.enrollment,
            );
            if (!studentFields.success || !enrollmentFields.success) {
              result.errored += 1;
              result.messages.push(
                `Row ${row.rowNumber}: invalid student or enrolment fields; nothing was imported for this row.`,
              );
              continue;
            }
            if (enrollmentFields.data.academicYearId !== academicYearId) {
              result.errored += 1;
              result.messages.push(
                `Row ${row.rowNumber}: enrolment belongs to a different academic year.`,
              );
              continue;
            }

            const normalized = normalizeEnrollmentNumber(
              studentFields.data.enrollmentNumber,
            );
            const existingName = existingNumbers.get(normalized);
            if (existingName !== undefined || seenInFile.has(normalized)) {
              result.skipped += 1;
              result.messages.push(
                existingName !== undefined
                  ? `Row ${row.rowNumber}: enrollment number already belongs to ${existingName}; the existing student was not changed.`
                  : `Row ${row.rowNumber}: duplicate enrollment number in this import; it was skipped.`,
              );
              continue;
            }

            const timestamp = now();
            const student: Student = {
              ...studentFields.data,
              id: newId(),
              normalizedEnrollmentNumber: normalized,
              createdAt: timestamp,
              updatedAt: timestamp,
            };
            const enrollment = makeEnrollment(student.id, enrollmentFields.data);
            await db.students.add(student);
            await db.studentEnrollments.add(enrollment);
            existingNumbers.set(normalized, student.name);
            seenInFile.add(normalized);
            result.inserted += 1;
          }
          return result;
        },
      );
    },
  };
}
