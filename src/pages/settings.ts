import { icon } from '../icons';
import { pluralize } from '../lib/format';
import type { ThemeMode } from '../lib/theme';

export interface SettingsView {
  themeMode: ThemeMode;
  installed: boolean;
  canInstall: boolean;
  isIos: boolean;
  taskCount: number;
  version: string;
  online: boolean;
  offlineReady: boolean;
  swRegistered: boolean;
}

export function renderSettings(view: SettingsView): string {
  const installTitle = view.installed
    ? 'Installed on this device'
    : view.canInstall
      ? 'Install NSS'
      : 'Install from your browser';

  const installSupport = view.installed
    ? 'Launches in standalone mode with no browser chrome.'
    : view.canInstall
      ? 'Get a full-screen, offline experience with its own app icon.'
      : view.isIos
        ? 'On iPhone or iPad, use Share → Add to Home Screen.'
        : 'Open this page in Chrome or Edge to use the install prompt.';

  const installAction =
    view.canInstall && !view.installed
      ? `<md-filled-button data-action="install">
          ${icon('download', { slot: 'icon' })}
          Install
        </md-filled-button>`
      : view.installed
        ? `<span class="badge">${icon('checkCircle', 'icon--sm')} Installed</span>`
        : '';

  return `
    <div class="page page--settings">
      <section class="settings-group" aria-labelledby="appearance-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="appearance-heading">Appearance</h2>
          <p class="settings-group__body">
            Material 3 colour roles adapt to your choice. Stored on this device.
          </p>
        </div>
        <div class="theme-options" role="radiogroup" aria-label="Theme">
          ${themeOption('system', 'System', 'Follow the device setting', 'contrast', view.themeMode)}
          ${themeOption('light', 'Light', 'Always use the light palette', 'lightMode', view.themeMode)}
          ${themeOption('dark', 'Dark', 'Always use the dark palette', 'darkMode', view.themeMode)}
        </div>
        <div class="palette" aria-hidden="true">
          <span class="palette__swatch palette__swatch--primary"></span>
          <span class="palette__swatch palette__swatch--secondary"></span>
          <span class="palette__swatch palette__swatch--tertiary"></span>
          <span class="palette__swatch palette__swatch--container"></span>
          <span class="palette__swatch palette__swatch--surface"></span>
        </div>
      </section>

      <section class="settings-group" aria-labelledby="install-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="install-heading">Install</h2>
          <p class="settings-group__body">
            NSS installs straight from the browser. No store account needed.
          </p>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon(view.installed ? 'checkCircle' : 'download')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">${installTitle}</span>
            <span class="settings-row__support">${installSupport}</span>
          </div>
          ${installAction}
        </div>
      </section>

      <section class="settings-group" aria-labelledby="storage-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="storage-heading">Local data</h2>
          <p class="settings-group__body">
            Everything lives in this browser profile. There is no server copy.
          </p>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('storage')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">${pluralize(view.taskCount, 'task')} stored</span>
            <span class="settings-row__support">
              localStorage · <span data-storage-usage>calculating…</span>
            </span>
          </div>
          <md-text-button class="button-danger" data-action="clear-all">
            ${icon('cleaningServices', { slot: 'icon' })}
            Reset
          </md-text-button>
        </div>
      </section>

      <section class="settings-group" aria-labelledby="about-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="about-heading">About</h2>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('info')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">NSS · v${view.version}</span>
            <span class="settings-row__support">
              Material Design 3 starter · local-only by construction
            </span>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('sync')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">Service worker</span>
            <span class="settings-row__support">
              ${
                view.offlineReady
                  ? 'Cache ready — the full app works offline.'
                  : view.swRegistered
                    ? 'Registered — precaching the app shell.'
                    : 'Registers after the first production load.'
              }
            </span>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('wifiOff')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">Network</span>
            <span class="settings-row__support">
              ${
                view.online
                  ? 'Online — no third-party requests are made.'
                  : 'Offline — serving the cached app shell.'
              }
            </span>
          </div>
        </div>
      </section>

      <footer class="page-footer">
        ${icon('lock')} No accounts. No servers. No telemetry.
      </footer>
    </div>
  `;
}

function themeOption(
  mode: ThemeMode,
  title: string,
  support: string,
  iconName: 'contrast' | 'lightMode' | 'darkMode',
  current: ThemeMode,
): string {
  return `
    <label class="theme-option" data-theme-option="${mode}">
      <span class="theme-option__icon">${icon(iconName)}</span>
      <span class="theme-option__text">
        <span class="theme-option__title">${title}</span>
        <span class="theme-option__support">${support}</span>
      </span>
      <md-radio
        name="appearance"
        value="${mode}"
        aria-label="${title} theme"
        ${mode === current ? 'checked' : ''}
      ></md-radio>
    </label>
  `;
}
