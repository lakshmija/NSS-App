/**
 * Format-neutral export document model.
 *
 * Reports, registers, statements and fundraiser data are mapped into this
 * structure by pure functions that read the same domain projections as the
 * on-screen pages. The PDF and Excel renderers consume only this model, so a
 * number printed in either file cannot be recalculated differently.
 *
 * No DOM, Lit, Dexie or library import belongs here. The module is pure.
 */
import type { UnitProfile } from '../../domain/settings';
import type { ReportLanguage } from '../../shared/report-language';

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export function isExportFormat(value: string | undefined): value is ExportFormat {
  return value === 'pdf' || value === 'xlsx';
}

export const EXPORT_FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: 'PDF',
  xlsx: 'Excel',
};

/**
 * How a cell is displayed and stored:
 * - text: string as supplied;
 * - integer: whole number;
 * - number: decimal number shown to two places;
 * - paise: integer paise, stored as numeric rupees in Excel and `₹` in PDF;
 * - date: `YYYY-MM-DD`, stored as a real date cell in Excel.
 */
export type ExportColumnKind =
  | 'text'
  | 'integer'
  | 'number'
  | 'paise'
  | 'date';

export interface ExportColumn {
  key: string;
  /** English label; always used by the PDF renderer (see module note below). */
  label: string;
  /** Malayalam label for Excel headers when Malayalam support is requested. */
  labelMl?: string;
  kind: ExportColumnKind;
  /** Preferred Excel width in characters. */
  width?: number;
}

/** The header text for a column in the requested report language. */
export function columnLabel(
  column: ExportColumn,
  language: ReportLanguage,
): string {
  if (language === 'en' || !column.labelMl) return column.label;
  if (language === 'ml') return column.labelMl;
  return `${column.label} / ${column.labelMl}`;
}

export type ExportCellValue = string | number | null;

export interface ExportRow {
  cells: Record<string, ExportCellValue>;
}

export interface ExportTable {
  title: string;
  columns: readonly ExportColumn[];
  rows: readonly ExportRow[];
  /** A totals row derived from the same projection as the visible report. */
  totals: ExportRow | null;
  /** Short rule reminder printed under the table. */
  note: string | null;
}

export interface ExportSheet {
  /** Excel worksheet name; sanitized to 31 characters without reserved symbols. */
  name: string;
  title: string;
  tables: readonly ExportTable[];
  notes: readonly string[];
}

export interface ExportFilterLine {
  label: string;
  value: string;
}

export interface ExportDocument {
  fileNameBase: string;
  title: string;
  schoolName: string;
  nssUnitNumber: string;
  programmeOfficerName: string;
  headerNote: string;
  yearLabel: string | null;
  filters: readonly ExportFilterLine[];
  /** Report language chosen for this export; Excel headers follow it. */
  language: ReportLanguage;
  /** ISO instant; proves when the local file was produced. */
  generatedAt: string;
  sheets: readonly ExportSheet[];
}

export interface ExportBuildContext {
  profile: UnitProfile;
  /** ISO instant, passed in so builders stay pure and testable. */
  now: string;
  /** Report language for Excel headers; defaults to English. */
  language?: ReportLanguage;
}

/** Excel worksheet names are limited to 31 characters and avoid `[]:*?/\\`. */
export function sanitizeSheetName(value: string): string {
  const cleaned = value
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'Sheet').slice(0, 31);
}

/** Convert stored whole minutes to a numeric decimal-hour value. */
export function minutesToHoursValue(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.round((Math.round(minutes) / 60) * 100) / 100;
}

/** Convert integer paise to a numeric rupee value for spreadsheet cells. */
export function paiseToRupeesValue(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/**
 * Plain text for PDF cells; spreadsheet rendering uses the raw value.
 *
 * This module stays ASCII-only on purpose: PDF is rendered with jsPDF's
 * built-in Helvetica font, which cannot encode the rupee sign or non-Latin
 * glyphs. Money therefore prints as `Rs`, dates use fixed English month
 * abbreviations instead of a device locale, and PDF column headings stay
 * English even when Malayalam was requested. Excel keeps the original Unicode
 * text and numeric values, including Malayalam headings, because spreadsheet
 * apps fall back to a Malayalam-capable font themselves.
 */
export function formatExportValue(
  value: ExportCellValue,
  kind: ExportColumnKind,
): string {
  if (value === null) return '';
  switch (kind) {
    case 'paise': {
      const paise = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(paise)) return '';
      const rounded = Math.round(paise);
      const rupees = Math.floor(Math.abs(rounded) / 100);
      const fraction = Math.abs(rounded) % 100;
      const sign = rounded < 0 ? '-' : '';
      return `${sign}Rs ${rupees.toLocaleString('en-IN')}.${String(fraction).padStart(2, '0')}`;
    }
    case 'date':
      return typeof value === 'string' ? formatExportDate(value) : String(value);
    case 'number':
      return typeof value === 'number' ? value.toFixed(2) : String(value);
    default:
      return String(value);
  }
}

const EXPORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Deterministic `DD MMM YYYY` text for files; invalid input passes through. */
export function formatExportDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const month = EXPORT_MONTHS[Number(match[2]) - 1];
  if (!month) return value;
  return `${match[3]} ${month} ${match[1]}`;
}

function fileSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** A deterministic, filesystem-safe local file name. */
export function exportFileName(
  document: ExportDocument,
  format: ExportFormat,
): string {
  const date = document.generatedAt.slice(0, 10);
  const year = document.yearLabel ? `-${fileSlug(document.yearLabel)}` : '';
  return `${fileSlug(document.fileNameBase)}${year}-${date}.${format}`;
}

/** Shared header fields; every export repeats the unit identity. */
export function exportHeader(
  context: ExportBuildContext,
): Omit<ExportDocument, 'fileNameBase' | 'title' | 'yearLabel' | 'filters' | 'sheets' | 'language'> {
  return {
    schoolName: context.profile.schoolName.trim() || 'NSS Officer Desk',
    nssUnitNumber: context.profile.nssUnitNumber.trim(),
    programmeOfficerName: context.profile.programmeOfficerName.trim(),
    headerNote: context.profile.reportHeaderNote.trim(),
    generatedAt: context.now,
  };
}

/** A one-line sum helper for totals rows; ignores blank or non-numeric cells. */
export function sumCells(
  rows: readonly ExportRow[],
  key: string,
): number {
  let total = 0;
  for (const row of rows) {
    const value = row.cells[key];
    if (typeof value === 'number' && Number.isFinite(value)) total += value;
  }
  return total;
}

/** Build a totals row by summing the requested numeric keys. */
export function numericTotals(
  rows: readonly ExportRow[],
  keys: readonly string[],
  labels: Record<string, ExportCellValue> = {},
): ExportRow {
  const cells: Record<string, ExportCellValue> = { ...labels };
  for (const key of keys) cells[key] = sumCells(rows, key);
  return { cells };
}
