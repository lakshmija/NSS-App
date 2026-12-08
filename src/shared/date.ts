/**
 * Date-only helpers. Date-only values are `YYYY-MM-DD` strings and are never
 * parsed as local instants, so attendance and academic dates cannot shift
 * across timezones.
 */

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Lexicographic comparison is safe for valid `YYYY-MM-DD` values. */
export function compareDateOnly(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

const DISPLAY_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Format a date-only value without applying a local timezone shift. */
export function formatDateOnly(value: string): string {
  if (!isDateOnly(value)) return value;
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return DISPLAY_FORMATTER.format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Convert a `Date` produced by a spreadsheet reader into a date-only value.
 * Spreadsheet date cells are UTC midnights, so read UTC components to avoid a
 * timezone shift.
 */
export function dateToDateOnly(value: Date): string | null {
  if (Number.isNaN(value.getTime())) return null;
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  const candidate = `${year}-${month}-${day}`;
  return isDateOnly(candidate) ? candidate : null;
}

const DAY_FIRST_DATE_PATTERN = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

/**
 * Parse a date from an imported spreadsheet or CSV cell.
 * Accepts `YYYY-MM-DD` and the common Indian `DD/MM/YYYY` / `DD-MM-YYYY`
 * forms. Returns `null` for a blank cell and `undefined` for invalid input.
 */
export function parseImportDate(value: string): string | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isDateOnly(trimmed)) return trimmed;

  const match = DAY_FIRST_DATE_PATTERN.exec(trimmed);
  if (!match) return undefined;
  const day = match[1]!.padStart(2, '0');
  const month = match[2]!.padStart(2, '0');
  const year = match[3]!;
  const candidate = `${year}-${month}-${day}`;
  return isDateOnly(candidate) ? candidate : undefined;
}
