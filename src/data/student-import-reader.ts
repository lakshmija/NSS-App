/**
 * Student import file reader.
 *
 * Supports `.xlsx` workbooks through the locally bundled `read-excel-file`
 * library and `.csv` text files. No file is uploaded anywhere; parsing happens
 * in the browser. Dates become date-only strings without timezone shifts. The
 * exported pure helpers are tested separately from the browser file API.
 */
import { readSheet } from 'read-excel-file/browser';
import {
  STUDENT_IMPORT_FIELDS,
  STUDENT_IMPORT_HEADERS,
} from '../domain/student-import';
import { dateToDateOnly } from '../shared/date';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_DATA_ROWS = 5000;

export type StudentImportFileErrorCode =
  | 'too-large'
  | 'unsupported'
  | 'empty'
  | 'invalid-file';

export class StudentImportFileError extends Error {
  constructor(
    readonly code: StudentImportFileErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StudentImportFileError';
  }
}

/** CSV template with headers only; it never contains fake student records. */
export function studentImportTemplateCsv(): string {
  return `${STUDENT_IMPORT_FIELDS.map(
    (field) => STUDENT_IMPORT_HEADERS[field],
  ).join(',')}\r\n`;
}

/**
 * Parse RFC-4180-style CSV: quoted fields, escaped quotes, CRLF/LF/CR line
 * endings and an optional UTF-8 byte-order mark.
 */
export function parseCsvRows(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]!;
    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"') {
      inQuotes = true;
    } else if (character === ',') {
      endField();
    } else if (character === '\n') {
      endRow();
    } else if (character === '\r') {
      if (source[index + 1] === '\n') index += 1;
      endRow();
    } else {
      field += character;
    }
  }

  if (inQuotes) {
    throw new StudentImportFileError(
      'invalid-file',
      'The CSV file has an unclosed quote. Nothing was imported.',
    );
  }
  if (field.length > 0 || row.length > 0) endRow();

  while (
    rows.length > 0 &&
    rows[rows.length - 1]!.every((value) => value.trim() === '')
  ) {
    rows.pop();
  }
  return rows;
}

/** Convert sheet cells (including Date cells) to safe display strings. */
export function rowsFromSheetData(
  sheet: readonly (readonly (string | number | boolean | Date | null)[])[],
): string[][] {
  return sheet.map((row) =>
    row.map((cell) => {
      if (cell === null) return '';
      if (cell instanceof Date) return dateToDateOnly(cell) ?? '';
      if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
      return String(cell);
    }),
  );
}

export async function readStudentImportFile(file: File): Promise<string[][]> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new StudentImportFileError(
      'too-large',
      'That file is larger than 5 MB. Choose a smaller student list.',
    );
  }

  const name = file.name.toLowerCase();
  let rows: string[][];
  if (name.endsWith('.csv') || file.type === 'text/csv') {
    rows = parseCsvRows(await file.text());
  } else if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) {
    try {
      const sheet = await readSheet(file, { trim: true });
      rows = rowsFromSheetData(sheet);
    } catch {
      throw new StudentImportFileError(
        'invalid-file',
        'That workbook could not be read. Save it as .xlsx or .csv and try again.',
      );
    }
  } else {
    throw new StudentImportFileError(
      'unsupported',
      'Choose an .xlsx workbook or a .csv file. Legacy .xls files must be saved as .xlsx first.',
    );
  }

  if (rows.length === 0 || rows.every((row) => row.every((cell) => !cell.trim()))) {
    throw new StudentImportFileError(
      'empty',
      'That file has no rows. Nothing was imported.',
    );
  }
  if (rows.length > MAX_IMPORT_DATA_ROWS + 1) {
    throw new StudentImportFileError(
      'too-large',
      `That file has more than ${MAX_IMPORT_DATA_ROWS} student rows. Split it into smaller imports.`,
    );
  }
  return rows;
}
