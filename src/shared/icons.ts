/*
 * Material Symbols (outlined, 400 weight), vendored from the
 * `@material-symbols/svg-400` package and inlined at build time. This keeps
 * icons crisp, themeable with currentColor, and entirely local — no icon font
 * download and no icon CDN.
 */
import accountBalanceWallet from '@material-symbols/svg-400/outlined/account_balance_wallet.svg?raw';
import add from '@material-symbols/svg-400/outlined/add.svg?raw';
import arrowBack from '@material-symbols/svg-400/outlined/arrow_back.svg?raw';
import assignment from '@material-symbols/svg-400/outlined/assignment.svg?raw';
import badge from '@material-symbols/svg-400/outlined/badge.svg?raw';
import bolt from '@material-symbols/svg-400/outlined/bolt.svg?raw';
import calendarMonth from '@material-symbols/svg-400/outlined/calendar_month.svg?raw';
import campaign from '@material-symbols/svg-400/outlined/campaign.svg?raw';
import checkCircle from '@material-symbols/svg-400/outlined/check_circle.svg?raw';
import chevronRight from '@material-symbols/svg-400/outlined/chevron_right.svg?raw';
import cloudDone from '@material-symbols/svg-400/outlined/cloud_done.svg?raw';
import cloudOff from '@material-symbols/svg-400/outlined/cloud_off.svg?raw';
import contrast from '@material-symbols/svg-400/outlined/contrast.svg?raw';
import dashboard from '@material-symbols/svg-400/outlined/dashboard.svg?raw';
import database from '@material-symbols/svg-400/outlined/database.svg?raw';
import darkMode from '@material-symbols/svg-400/outlined/dark_mode.svg?raw';
import deleteIcon from '@material-symbols/svg-400/outlined/delete.svg?raw';
import description from '@material-symbols/svg-400/outlined/description.svg?raw';
import download from '@material-symbols/svg-400/outlined/download.svg?raw';
import error from '@material-symbols/svg-400/outlined/error.svg?raw';
import eventAvailable from '@material-symbols/svg-400/outlined/event_available.svg?raw';
import groups from '@material-symbols/svg-400/outlined/groups.svg?raw';
import info from '@material-symbols/svg-400/outlined/info.svg?raw';
import lightMode from '@material-symbols/svg-400/outlined/light_mode.svg?raw';
import lock from '@material-symbols/svg-400/outlined/lock.svg?raw';
import moreHoriz from '@material-symbols/svg-400/outlined/more_horiz.svg?raw';
import payments from '@material-symbols/svg-400/outlined/payments.svg?raw';
import person from '@material-symbols/svg-400/outlined/person.svg?raw';
import receiptLong from '@material-symbols/svg-400/outlined/receipt_long.svg?raw';
import refresh from '@material-symbols/svg-400/outlined/refresh.svg?raw';
import save from '@material-symbols/svg-400/outlined/save.svg?raw';
import school from '@material-symbols/svg-400/outlined/school.svg?raw';
import settings from '@material-symbols/svg-400/outlined/settings.svg?raw';
import storage from '@material-symbols/svg-400/outlined/storage.svg?raw';
import sync from '@material-symbols/svg-400/outlined/sync.svg?raw';
import syncProblem from '@material-symbols/svg-400/outlined/sync_problem.svg?raw';
import volunteerActivism from '@material-symbols/svg-400/outlined/volunteer_activism.svg?raw';
import wifi from '@material-symbols/svg-400/outlined/wifi.svg?raw';
import wifiOff from '@material-symbols/svg-400/outlined/wifi_off.svg?raw';

const ICONS = {
  accountBalanceWallet,
  add,
  arrowBack,
  assignment,
  badge,
  bolt,
  calendarMonth,
  campaign,
  checkCircle,
  chevronRight,
  cloudDone,
  cloudOff,
  contrast,
  dashboard,
  database,
  darkMode,
  delete: deleteIcon,
  description,
  download,
  error,
  eventAvailable,
  groups,
  info,
  lightMode,
  lock,
  moreHoriz,
  payments,
  person,
  receiptLong,
  refresh,
  save,
  school,
  settings,
  storage,
  sync,
  syncProblem,
  volunteerActivism,
  wifi,
  wifiOff,
} as const;

export type IconName = keyof typeof ICONS;

export interface IconOptions {
  /** Extra class names for sizing/colour. */
  className?: string;
  /** Optional slot name, for @material/web components that expose an icon slot. */
  slot?: string;
}

/**
 * Render a Material Symbols glyph as inline SVG that inherits currentColor.
 */
export function icon(
  name: IconName,
  options: IconOptions | string = {},
): string {
  const opts = typeof options === 'string' ? { className: options } : options;
  const source = ICONS[name];
  const inner = source
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim();
  const className = `icon${opts.className ? ` ${opts.className}` : ''}`;
  const slot = opts.slot ? ` slot="${opts.slot}"` : '';

  return `<svg class="${className}" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true" focusable="false"${slot}>${inner}</svg>`;
}
