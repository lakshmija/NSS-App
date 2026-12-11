/**
 * Converts the format-neutral export document into rows for the locally bundled
 * spreadsheet writer. Pure and testable: it never touches the DOM or a library.
 *
 * Numeric columns keep real numeric cells with a display format; money stays
 * numeric rupees converted once from integer paise. No value is rendered as an
 * image or a pre-formatted string.
 */
import type {
  Cell,
  CellObject,
  Row,
  Sheet,
} from 'write-excel-file/browser';
import {
  columnLabel,
  formatExportValue,
  paiseToRupeesValue,
  sanitizeSheetName,
  type ExportCellValue,
  type ExportColumn,
  type ExportDocument,
  type ExportTable,
} from './export-document';

const HEADER_FILL = '#1f365a';
const HEADER_TEXT = '#ffffff';
const TOTALS_FILL = '#e8eef7';
const BORDER = '#9aa7ba';

function columnWidth(column: ExportColumn): number {
  if (column.width) return column.width;
  switch (column.kind) {
    case 'date':
      return 14;
    case 'paise':
      return 15;
    case 'integer':
    case 'number':
      return 11;
    default:
      return 20;
  }
}

function alignFor(column: ExportColumn): 'left' | 'right' {
  return column.kind === 'text' ? 'left' : 'right';
}

function numberFormat(kind: ExportColumn['kind']): string | undefined {
  switch (kind) {
    case 'integer':
      return '0';
    case 'number':
      return '0.00';
    case 'paise':
      return '#,##0.00';
    case 'date':
      return 'dd-mmm-yyyy';
    default:
      return undefined;
  }
}

function dateCell(value: string): Cell {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return { value, type: String };
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return { value: date, type: Date, format: 'dd-mmm-yyyy' };
}

function toCell(value: ExportCellValue, column: ExportColumn): Cell {
  if (value === null || value === '') return null;
  if (column.kind === 'date' && typeof value === 'string') {
    return dateCell(value);
  }
  if (column.kind === 'text') {
    return { value: String(value), type: String, align: 'left', wrap: true };
  }
  const numeric =
    typeof value === 'number'
      ? value
      : Number.isFinite(Number(value))
        ? Number(value)
        : null;
  if (numeric === null) {
    return { value: String(value), type: String, align: alignFor(column) };
  }
  const stored = column.kind === 'paise' ? paiseToRupeesValue(numeric) : numeric;
  return {
    value: stored,
    type: Number,
    format: numberFormat(column.kind),
    align: 'right',
  };
}

function rowValues(
  row: Readonly<Record<string, ExportCellValue>>,
  columns: readonly ExportColumn[],
): Row {
  return columns.map((column) => toCell(row[column.key] ?? null, column));
}

function blankRow(): Row {
  return [null];
}

/**
 * One table becomes exactly a header row plus its data rows (and a totals row
 * when the projection provides one). No titles, school headers, filter lines
 * or notes are written: the worksheet contains only data and headers, and
 * the file name carries the report and year instead.
 */
function tableRows(table: ExportTable, language: ExportDocument['language']): Row[] {
  const rows: Row[] = [];
  const headerCells: Row = table.columns.map((column) => ({
    value: columnLabel(column, language),
    type: String,
    fontWeight: 'bold',
    backgroundColor: HEADER_FILL,
    textColor: HEADER_TEXT,
    borderStyle: 'thin',
    borderColor: BORDER,
    align: alignFor(column),
    wrap: true,
  }));
  rows.push(headerCells);
  for (const row of table.rows) rows.push(rowValues(row.cells, table.columns));
  if (table.totals) {
    rows.push(
      rowValues(table.totals.cells, table.columns).map((cell) => {
        if (cell === null) return null;
        return {
          ...(cell as CellObject),
          fontWeight: 'bold',
          backgroundColor: TOTALS_FILL,
          topBorderStyle: 'thin',
          topBorderColor: BORDER,
          bottomBorderStyle: 'double',
          bottomBorderColor: BORDER,
        };
      }),
    );
  }
  return rows;
}

/** Build the workbook sheet data consumed by `write-excel-file/browser`. */
export function buildWorkbookSheets(document: ExportDocument): Sheet<Blob>[] {
  return document.sheets.map((sheet) => {
    const columnCount = Math.max(
      1,
      ...sheet.tables.map((table) => table.columns.length),
    );
    const rows: Row[] = [];
    sheet.tables.forEach((table, index) => {
      if (index > 0) rows.push(blankRow());
      rows.push(...tableRows(table, document.language));
    });
    if (rows.length === 0) rows.push(blankRow());

    const widestTable = sheet.tables.reduce<ExportTable | null>(
      (widest, table) =>
        !widest || table.columns.length > widest.columns.length ? table : widest,
      null,
    );
    const widths = Array.from({ length: columnCount }, (_, index) => {
      const column = widestTable?.columns[index];
      return { width: column ? columnWidth(column) : 16 };
    });

    return {
      sheet: sanitizeSheetName(sheet.name),
      data: rows,
      columns: widths,
      stickyRowsCount: 1,
      stickyColumnsCount: 1,
      showGridLines: false,
    } satisfies Sheet<Blob>;
  });
}

/** A stable text preview used by tests; never written to a file. */
export function workbookCellText(value: ExportCellValue, column: ExportColumn): string {
  return formatExportValue(value, column.kind);
}
