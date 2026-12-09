/**
 * Money conversions shared by finance forms, domain calculations and reports.
 *
 * Money is always stored as integer paise. Rupees are an input and display
 * format only; no floating-point rupee value is ever accumulated. Input accepts
 * at most two decimal places and is converted once, at the edge.
 */

/** ₹100 crore. Keeps every amount a safe integer in paise. */
export const MAX_AMOUNT_PAISE = 100_000_000_000;

const RUPEES_INPUT_PATTERN = /^\d+(?:\.\d{1,2})?$/;

/**
 * Parse a rupee string into integer paise.
 *
 * Returns `null` for blank, malformed, out-of-range or (by default) zero input.
 * Pass `{ allowZero: true }` for optional descriptive amounts such as a ticket
 * price, where zero is a valid supplied value.
 */
export function parseRupeesToPaise(
  value: string,
  options: { allowZero?: boolean } = {},
): number | null {
  const trimmed = value.trim();
  if (!trimmed || !RUPEES_INPUT_PATTERN.test(trimmed)) return null;

  const [wholePart = '0', fractionPart = ''] = trimmed.split('.');
  const wholeRupees = Number(wholePart);
  if (!Number.isSafeInteger(wholeRupees)) return null;

  const fraction = fractionPart.padEnd(2, '0');
  const paise = wholeRupees * 100 + Number(fraction);

  if (!Number.isSafeInteger(paise) || paise > MAX_AMOUNT_PAISE) return null;
  if (paise === 0 && !options.allowZero) return null;
  return paise;
}

function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}`;
}

/** Format integer paise as rupees, for example `500000 -> "₹5,000.00"`. */
export function formatPaiseAsRupees(paise: number): string {
  if (!Number.isFinite(paise)) return '₹0.00';
  const rounded = Math.round(paise);
  const sign = rounded < 0 ? '-' : '';
  const absolute = Math.abs(rounded);
  const rupees = Math.floor(absolute / 100);
  const fraction = absolute % 100;
  return `${sign}₹${groupIndianDigits(String(rupees))}.${String(fraction).padStart(2, '0')}`;
}

/** Format integer paise for an editable rupee field, for example `500050 -> "5000.5"`. */
export function formatPaiseAsRupeeInput(paise: number | null): string {
  if (paise === null || !Number.isFinite(paise) || paise < 0) return '';
  const rounded = Math.round(paise);
  const rupees = Math.floor(rounded / 100);
  const fraction = rounded % 100;
  if (fraction === 0) return String(rupees);
  return `${rupees}.${String(fraction).padStart(2, '0').replace(/0$/, '')}`;
}
