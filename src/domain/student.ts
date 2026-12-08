/**
 * Student identity and year-specific enrolment.
 *
 * A student's identity is stable across academic years. Grade, stream, batch
 * and status live in `StudentEnrollment` rows so a later year never rewrites
 * earlier history. The module is pure: no DOM, Lit, Dexie or browser imports.
 */

export const STUDENT_ENROLLMENT_STATUSES = [
  'active',
  'completed',
  'inactive',
] as const;
export type StudentEnrollmentStatus =
  (typeof STUDENT_ENROLLMENT_STATUSES)[number];

export const STUDENT_ENROLLMENT_STATUS_LABELS: Record<
  StudentEnrollmentStatus,
  string
> = {
  active: 'Active',
  completed: 'Completed',
  inactive: 'Inactive',
};

export interface Student {
  id: string;
  /** Display form exactly as supplied, trimmed. */
  enrollmentNumber: string;
  /** Trimmed, upper-cased form used for the unique index and comparisons. */
  normalizedEnrollmentNumber: string;
  applicationNumber: string;
  name: string;
  /** Optional and personal: never log this value. */
  phone: string;
  /** Date-only value; never log this value. */
  dateOfBirth: string | null;
  gender: string;
  bloodType: string;
  nssEnrollmentDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentInput {
  enrollmentNumber: string;
  applicationNumber: string;
  name: string;
  phone: string;
  dateOfBirth: string | null;
  gender: string;
  bloodType: string;
  nssEnrollmentDate: string | null;
}

export interface StudentEnrollment {
  id: string;
  studentId: string;
  academicYearId: string;
  /** For example Plus One or Plus Two. Two consecutive batches may be active. */
  batchLabel: string;
  grade: string;
  stream: string;
  status: StudentEnrollmentStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnrollmentInput {
  academicYearId: string;
  batchLabel: string;
  grade: string;
  stream: string;
  status: StudentEnrollmentStatus;
  startDate: string | null;
  endDate: string | null;
}

/**
 * Enrollment numbers are unique after trimming and case normalisation. Internal
 * spacing is preserved because it may be meaningful on a school register.
 */
export function normalizeEnrollmentNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function compareStudents(left: Student, right: Student): number {
  const nameOrder = left.name.localeCompare(right.name, undefined, {
    sensitivity: 'base',
  });
  if (nameOrder !== 0) return nameOrder;
  return left.normalizedEnrollmentNumber.localeCompare(
    right.normalizedEnrollmentNumber,
  );
}

export function isEnrollmentActive(enrollment: StudentEnrollment): boolean {
  return enrollment.status === 'active';
}
