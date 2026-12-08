/**
 * Pure mapping and preview rules for the student spreadsheet import.
 *
 * The officer maps spreadsheet columns to fields, sees row-level results and
 * only then commits. Nothing here writes to IndexedDB. Duplicate detection is
 * case-insensitive and existing students are never overwritten.
 */
import { parseImportDate } from '../shared/date';
import {
  normalizeEnrollmentNumber,
  type EnrollmentInput,
  type StudentInput,
} from './student';

export const STUDENT_IMPORT_FIELDS = [
  'enrollmentNumber',
  'name',
  'applicationNumber',
  'phone',
  'dateOfBirth',
  'gender',
  'bloodType',
  'grade',
  'stream',
  'batchLabel',
  'nssEnrollmentDate',
] as const;

export type StudentImportField = (typeof STUDENT_IMPORT_FIELDS)[number];

export const STUDENT_IMPORT_REQUIRED_FIELDS = [
  'enrollmentNumber',
  'name',
] as const satisfies readonly StudentImportField[];

export const STUDENT_IMPORT_FIELD_LABELS: Record<StudentImportField, string> =
  {
    enrollmentNumber: 'Enrollment number',
    name: 'Student name',
    applicationNumber: 'Application number',
    phone: 'Phone',
    dateOfBirth: 'Date of birth',
    gender: 'Gender',
    bloodType: 'Blood type',
    grade: 'Grade / class',
    stream: 'Stream',
    batchLabel: 'Batch label',
    nssEnrollmentDate: 'NSS enrollment date',
  };

/** Canonical template headers, in template order. */
export const STUDENT_IMPORT_HEADERS: Record<StudentImportField, string> = {
  enrollmentNumber: 'enrollmentNumber',
  name: 'name',
  applicationNumber: 'applicationNumber',
  phone: 'phone',
  dateOfBirth: 'dateOfBirth',
  gender: 'gender',
  bloodType: 'bloodType',
  grade: 'grade',
  stream: 'stream',
  batchLabel: 'batchLabel',
  nssEnrollmentDate: 'nssEnrollmentDate',
};

export type StudentImportMapping = Record<StudentImportField, number | null>;

export type StudentImportStatus = 'ready' | 'skipped' | 'error';

export interface StudentImportPreviewRow {
  /** One-based spreadsheet row number, including the header row. */
  rowNumber: number;
  enrollmentNumber: string;
  name: string;
  status: StudentImportStatus;
  message: string;
  student: StudentInput | null;
  enrollment: EnrollmentInput | null;
}

export interface StudentImportPreview {
  rows: StudentImportPreviewRow[];
  total: number;
  ready: number;
  skipped: number;
  errored: number;
}

export interface StudentImportPreviewContext {
  academicYearId: string;
  defaultBatchLabel: string;
  defaultGrade: string;
  defaultStream: string;
  existingStudents: readonly {
    normalizedEnrollmentNumber: string;
    name: string;
  }[];
}

const HEADER_ALIASES: Record<StudentImportField, readonly string[]> = {
  enrollmentNumber: [
    'enrollmentnumber',
    'enrolmentnumber',
    'enrollmentno',
    'enrolmentno',
    'nssenrollmentnumber',
    'register number',
    'registernumber',
  ],
  name: ['name', 'studentname', 'fullname'],
  applicationNumber: ['applicationnumber', 'applicationno'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber'],
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate'],
  gender: ['gender', 'sex'],
  bloodType: ['bloodtype', 'bloodgroup'],
  grade: ['grade', 'class', 'standard'],
  stream: ['stream', 'section'],
  batchLabel: ['batchlabel', 'batch', 'batchyear'],
  nssEnrollmentDate: ['nssenrollmentdate', 'nssdateofenrollment'],
};

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Best-effort mapping from the first row of the sheet to target fields. */
export function autoMapStudentImport(
  headers: readonly string[],
): StudentImportMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping = Object.fromEntries(
    STUDENT_IMPORT_FIELDS.map((field) => [field, null]),
  ) as StudentImportMapping;

  for (const field of STUDENT_IMPORT_FIELDS) {
    const aliases = HEADER_ALIASES[field];
    const index = normalized.findIndex((header) => aliases.includes(header));
    mapping[field] = index >= 0 ? index : null;
  }
  return mapping;
}

export function emptyStudentImportMapping(): StudentImportMapping {
  return Object.fromEntries(
    STUDENT_IMPORT_FIELDS.map((field) => [field, null]),
  ) as StudentImportMapping;
}

export function isStudentImportMappingValid(
  mapping: StudentImportMapping,
): boolean {
  return STUDENT_IMPORT_REQUIRED_FIELDS.every(
    (field) => mapping[field] !== null,
  );
}

function cell(row: readonly string[], index: number | null): string {
  if (index === null) return '';
  return (row[index] ?? '').trim();
}

/**
 * Build a preview for every data row. Header row is row 1; the first data row
 * is row 2. Existing students and in-file duplicates are skipped, never
 * overwritten.
 */
export function previewStudentImport(options: {
  rows: readonly (readonly string[])[];
  mapping: StudentImportMapping;
  context: StudentImportPreviewContext;
}): StudentImportPreview {
  const { rows, mapping, context } = options;
  const dataRows = rows.slice(1);
  const existingByNumber = new Map(
    context.existingStudents.map((student) => [
      student.normalizedEnrollmentNumber,
      student.name,
    ]),
  );
  const seenInFile = new Map<string, number>();
  const previewRows: StudentImportPreviewRow[] = [];

  dataRows.forEach((row, index) => {
    const rowNumber = index + 2;
    const enrollmentNumber = cell(row, mapping.enrollmentNumber);
    const name = cell(row, mapping.name);
    const empty = row.every((value) => value.trim() === '');
    if (empty) return;

    const base = { rowNumber, enrollmentNumber, name };
    const fail = (
      status: StudentImportStatus,
      message: string,
    ): StudentImportPreviewRow => ({
      ...base,
      status,
      message,
      student: null,
      enrollment: null,
    });

    const missing: string[] = [];
    if (!enrollmentNumber) missing.push('enrollment number');
    if (!name) missing.push('student name');
    if (missing.length > 0) {
      previewRows.push(fail('error', `Missing ${missing.join(' and ')}.`));
      return;
    }
    if (enrollmentNumber.length > 60) {
      previewRows.push(
        fail('error', 'Enrollment number must be 60 characters or fewer.'),
      );
      return;
    }
    if (name.length > 160) {
      previewRows.push(
        fail('error', 'Student name must be 160 characters or fewer.'),
      );
      return;
    }

    const normalized = normalizeEnrollmentNumber(enrollmentNumber);
    const existingName = existingByNumber.get(normalized);
    if (existingName !== undefined) {
      previewRows.push(
        fail(
          'skipped',
          `Enrollment number ${enrollmentNumber} already belongs to ${existingName}. Existing students are never overwritten.`,
        ),
      );
      return;
    }
    const firstRow = seenInFile.get(normalized);
    if (firstRow !== undefined) {
      previewRows.push(
        fail(
          'skipped',
          `Duplicate enrollment number ${enrollmentNumber} in this file; row ${firstRow} will be imported instead.`,
        ),
      );
      return;
    }

    const dateOfBirth = parseImportDate(cell(row, mapping.dateOfBirth));
    const nssEnrollmentDate = parseImportDate(
      cell(row, mapping.nssEnrollmentDate),
    );
    if (dateOfBirth === undefined || nssEnrollmentDate === undefined) {
      previewRows.push(
        fail('error', 'Dates must be YYYY-MM-DD or DD/MM/YYYY.'),
      );
      return;
    }

    const batchLabel =
      cell(row, mapping.batchLabel) || context.defaultBatchLabel.trim();
    if (!batchLabel) {
      previewRows.push(
        fail(
          'error',
          'A batch label is required. Enter one above or map a batch column.',
        ),
      );
      return;
    }

    const student: StudentInput = {
      enrollmentNumber,
      name,
      applicationNumber: cell(row, mapping.applicationNumber).slice(0, 60),
      phone: cell(row, mapping.phone).slice(0, 30),
      dateOfBirth,
      gender: cell(row, mapping.gender).slice(0, 40),
      bloodType: cell(row, mapping.bloodType).slice(0, 20),
      nssEnrollmentDate,
    };
    const enrollment: EnrollmentInput = {
      academicYearId: context.academicYearId,
      batchLabel: batchLabel.slice(0, 60),
      grade:
        cell(row, mapping.grade).slice(0, 40) || context.defaultGrade.trim(),
      stream:
        cell(row, mapping.stream).slice(0, 80) || context.defaultStream.trim(),
      status: 'active',
      startDate: null,
      endDate: null,
    };

    seenInFile.set(normalized, rowNumber);
    previewRows.push({
      ...base,
      status: 'ready',
      message: `Ready to add to ${batchLabel}.`,
      student,
      enrollment,
    });
  });

  const counts = {
    total: previewRows.length,
    ready: previewRows.filter((row) => row.status === 'ready').length,
    skipped: previewRows.filter((row) => row.status === 'skipped').length,
    errored: previewRows.filter((row) => row.status === 'error').length,
  };
  return { rows: previewRows, ...counts };
}
