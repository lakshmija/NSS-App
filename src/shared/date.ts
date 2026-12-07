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
