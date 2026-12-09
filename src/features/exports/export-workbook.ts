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
const NOTE_TEXT = '#4a4a4a';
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

function headingRow(
  value: string,
  columnCount: number,
  options: { bold?: boolean; size?: number; color?: string } = {},
): Row {
  const cell: CellObject = {
    value,
    type: String,
    fontWeight: options.bold ? 'bold' : undefined,
    fontSize: options.size ?? 10,
    textColor: options.color,
    columnSpan: Math.max(1, columnCount),
    align: 'left',
  };
  return [cell];
}

function blankRow(): Row {
  return [null];
}

function tableRows(
  table: ExportTable,
): { rows: Row[]; headerIndex: number } {
  const rows: Row[] = [];
  rows.push(
    headingRow(table.title, table.columns.length, { bold: true, size: 11 }),
  );
  const headerCells: Row = table.columns.map((column) => ({
    value: column.label,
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
  const headerIndex = rows.length;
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
  if (table.note) {
    rows.push([
      {
        value: table.note,
        type: String,
        fontStyle: 'italic',
        textColor: NOTE_TEXT,
        columnSpan: Math.max(1, table.columns.length),
        wrap: true,
      },
    ]);
  }
  rows.push(blankRow());
  return { rows, headerIndex };
}

/** Build the workbook sheet data consumed by `write-excel-file/browser`. */
export function buildWorkbookSheets(document: ExportDocument): Sheet<Blob>[] {
  return document.sheets.map((sheet) => {
    const columnCount = Math.max(
      1,
      ...sheet.tables.map((table) => table.columns.length),
    );
    const rows: Row[] = [];
    rows.push(
      headingRow(document.schoolName, columnCount, { bold: true, size: 14 }),
    );
    const unitParts = [
      document.nssUnitNumber ? `NSS Unit ${document.nssUnitNumber}` : '',
      document.programmeOfficerName
        ? `Programme Officer: ${document.programmeOfficerName}`
        : '',
    ].filter(Boolean);
    if (unitParts.length) rows.push(headingRow(unitParts.join(' · '), columnCount));
    rows.push(
      headingRow(sheet.title, columnCount, { bold: true, size: 12 }),
    );
    rows.push(
      headingRow(
        `${document.yearLabel ? `Academic year: ${document.yearLabel} · ` : ''}Generated: ${document.generatedAt.slice(0, 10)}`,
        columnCount,
      ),
    );
    const filterText =
      document.filters.length === 0
        ? 'Filters: none'
        : `Filters: ${document.filters
            .map((filter) => `${filter.label}: ${filter.value}`)
            .join(' · ')}`;
    rows.push(headingRow(filterText, columnCount, { size: 9 }));
    if (document.headerNote) {
      rows.push(headingRow(document.headerNote, columnCount, { size: 9 }));
    }
    rows.push(blankRow());

    let firstHeaderIndex = 0;
    for (const table of sheet.tables) {
      const result = tableRows(table);
      if (firstHeaderIndex === 0) firstHeaderIndex = rows.length + result.headerIndex;
      rows.push(...result.rows);
    }

    for (const note of sheet.notes) {
      rows.push([
        {
          value: note,
          type: String,
          fontStyle: 'italic',
          textColor: NOTE_TEXT,
          columnSpan: columnCount,
          wrap: true,
        },
      ]);
    }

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
      stickyRowsCount:
        sheet.tables.length === 1
          ? firstHeaderIndex
          : Math.min(firstHeaderIndex, 6),
      stickyColumnsCount: 1,
      showGridLines: false,
    } satisfies Sheet<Blob>;
  });
}

/** A stable text preview used by tests; never written to a file. */
export function workbookCellText(value: ExportCellValue, column: ExportColumn): string {
  return formatExportValue(value, column.kind);
}
