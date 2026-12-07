/*
 * Material Symbols (outlined, 400 weight), vendored from the
 * `@material-symbols/svg-400` package and inlined at build time. This keeps
 * icons crisp, themeable with currentColor, and entirely local — no icon font
 * download and no icon CDN.
 */
import add from '@material-symbols/svg-400/outlined/add.svg?raw';
import android from '@material-symbols/svg-400/outlined/android.svg?raw';
import bolt from '@material-symbols/svg-400/outlined/bolt.svg?raw';
import checkCircle from '@material-symbols/svg-400/outlined/check_circle.svg?raw';
import checklist from '@material-symbols/svg-400/outlined/checklist.svg?raw';
import chevronRight from '@material-symbols/svg-400/outlined/chevron_right.svg?raw';
import cleaningServices from '@material-symbols/svg-400/outlined/cleaning_services.svg?raw';
import cloudOff from '@material-symbols/svg-400/outlined/cloud_off.svg?raw';
import contrast from '@material-symbols/svg-400/outlined/contrast.svg?raw';
import darkMode from '@material-symbols/svg-400/outlined/dark_mode.svg?raw';
import deleteIcon from '@material-symbols/svg-400/outlined/delete.svg?raw';
import deleteSweep from '@material-symbols/svg-400/outlined/delete_sweep.svg?raw';
import download from '@material-symbols/svg-400/outlined/download.svg?raw';
import extension from '@material-symbols/svg-400/outlined/extension.svg?raw';
import home from '@material-symbols/svg-400/outlined/home.svg?raw';
import inbox from '@material-symbols/svg-400/outlined/inbox.svg?raw';
import info from '@material-symbols/svg-400/outlined/info.svg?raw';
import lightMode from '@material-symbols/svg-400/outlined/light_mode.svg?raw';
import lock from '@material-symbols/svg-400/outlined/lock.svg?raw';
import palette from '@material-symbols/svg-400/outlined/palette.svg?raw';
import settings from '@material-symbols/svg-400/outlined/settings.svg?raw';
import storage from '@material-symbols/svg-400/outlined/storage.svg?raw';
import sync from '@material-symbols/svg-400/outlined/sync.svg?raw';
import taskAlt from '@material-symbols/svg-400/outlined/task_alt.svg?raw';
import wifiOff from '@material-symbols/svg-400/outlined/wifi_off.svg?raw';

const ICONS = {
  add,
  android,
  bolt,
  checkCircle,
  checklist,
  chevronRight,
  cleaningServices,
  cloudOff,
  contrast,
  darkMode,
  delete: deleteIcon,
  deleteSweep,
  download,
  extension,
  home,
  inbox,
  info,
  lightMode,
  lock,
  palette,
  settings,
  storage,
  sync,
  taskAlt,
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
export function icon(name: IconName, options: IconOptions | string = {}): string {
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
