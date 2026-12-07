/**
 * Duration conversions shared by forms, domain calculations and reports.
 *
 * Durations are always stored as whole minutes. Decimal hours are an input and
 * display format only. Input supports at most two decimal places and is rounded
 * to the nearest whole minute once, at the edge.
 */

export const MAX_DURATION_MINUTES = 10_000 * 60;

const HOURS_INPUT_PATTERN = /^\d+(?:\.\d{1,2})?$/;

/**
 * Parse a non-negative decimal-hour string into whole minutes.
 * Returns `null` for blank, negative, malformed or out-of-range input.
 */
export function parseHoursInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed || !HOURS_INPUT_PATTERN.test(trimmed)) return null;

  const [wholePart = '0', fractionPart = ''] = trimmed.split('.');
  const wholeHours = Number(wholePart);
  if (!Number.isSafeInteger(wholeHours)) return null;

  const fraction = fractionPart.padEnd(2, '0');
  const fractionMinutes = Math.round((Number(fraction) / 100) * 60);
  const minutes = wholeHours * 60 + fractionMinutes;

  if (!Number.isSafeInteger(minutes) || minutes > MAX_DURATION_MINUTES) {
    return null;
  }
  return minutes;
}

/** Convert a validated numeric hour value (for example from JSON) to minutes. */
export function hoursNumberToMinutes(hours: number): number | null {
  if (!Number.isFinite(hours) || hours < 0) return null;
  const minutes = Math.round(hours * 60);
  if (!Number.isSafeInteger(minutes) || minutes > MAX_DURATION_MINUTES) {
    return null;
  }
  return minutes;
}

/** Display minutes as hours, for example `90 -> "1.5 h"`. */
export function formatMinutesAsHours(minutes: number): string {
  const safeMinutes =
    Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
  const roundedHours = Math.round((safeMinutes / 60) * 100) / 100;
  return `${roundedHours} h`;
}

/** Format minutes for an editable decimal-hour field, for example `90 -> "1.5"`. */
export function formatMinutesAsHourInput(minutes: number | null): string {
  if (minutes === null) return '';
  const safeMinutes =
    Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
  return String(Math.round((safeMinutes / 60) * 100) / 100);
}
