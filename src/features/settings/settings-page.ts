import {
  isUnitProfileConfigured,
  type UnitProfile,
} from '../../domain/settings';
import type { StorageSnapshot } from '../../pwa/storage';
import { formatBytes } from '../../shared/format';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import type { ThemeMode } from '../../shared/theme';
import type { BackupView } from '../backup/backup-controller';
import {
  BACKUP_TABLE_LABELS,
  BACKUP_TABLE_ORDER,
} from '../../domain/backup';

export interface SettingsView {
  profile: UnitProfile;
  profileError: string | null;
  fieldErrors: Record<string, string>;
  saving: boolean;
  saved: boolean;
  themeMode: ThemeMode;
  installed: boolean;
  canInstall: boolean;
  isIos: boolean;
  version: string;
  online: boolean;
  offlineReady: boolean;
  swRegistered: boolean;
  storage: StorageSnapshot;
  storageRequesting: boolean;
  /** Optional local-backup/restore state rendered in the storage section. */
  backup?: BackupView;
}

function persistenceTitle(storage: StorageSnapshot): string {
  if (storage.persisted === true) return 'Persistent storage granted';
  if (storage.persisted === false) return 'Best-effort storage';
  return storage.supported ? 'Persistence status unknown' : 'Storage API unavailable';
}

function usageText(storage: StorageSnapshot): string {
  if (storage.usageBytes === null && storage.quotaBytes === null) {
    return 'Usage information unavailable';
  }
  if (storage.usageBytes !== null && storage.quotaBytes !== null) {
    return `${formatBytes(storage.usageBytes)} used of ${formatBytes(storage.quotaBytes)} available`;
  }
  if (storage.usageBytes !== null) {
    return `${formatBytes(storage.usageBytes)} used`;
  }
  return `${formatBytes(storage.quotaBytes)} available`;
}

function field(
  name: string,
  label: string,
  value: string,
  maxLength: number,
  error: string | undefined,
): string {
  return `
    <md-outlined-text-field
      class="settings-field"
      name="${name}"
      label="${label}"
      value="${escapeHtml(value)}"
      maxlength="${maxLength}"
      ${error ? `error error-text="${escapeHtml(error)}"` : ''}
    ></md-outlined-text-field>
  `;
}

export function renderSettings(view: SettingsView): string {
  const configured = isUnitProfileConfigured(view.profile);
  const installTitle = view.installed
    ? 'Installed on this device'
    : view.canInstall
      ? 'Install NSS Officer Desk'
      : 'Install from your browser';

  const installSupport =
    !view.installed && !view.canInstall && view.isIos
      ? 'On iPhone or iPad, use Share → Add to Home Screen.'
      : '';

  const installAction =
    view.canInstall && !view.installed
      ? `<md-filled-button data-action="install">
          ${icon('download', { slot: 'icon' })}
          Install
        </md-filled-button>`
      : view.installed
        ? `<span class="badge">${icon('checkCircle', 'icon--sm')} Installed</span>`
        : '';

  const statusMessage = view.saving
    ? 'Saving to IndexedDB…'
    : view.saved
      ? 'Saved on this device.'
      : '';

  return `
    <div class="page page--settings" data-testid="settings-page">
      <header class="page-heading">
        <h1 class="page-heading__title">Settings</h1>
        <span class="badge">${configured ? 'Configured' : 'Setup needed'}</span>
      </header>

      ${
        view.profileError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Stored settings could not be read</p>
                <p class="callout__body">${escapeHtml(view.profileError)}</p>
              </div>
            </div>`
          : ''
      }

      <section class="settings-group" aria-labelledby="unit-profile-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="unit-profile-heading">Unit profile</h2>
        </div>
        <form class="settings-form" id="settings-form" novalidate>
          ${field(
            'schoolName',
            'School name',
            view.profile.schoolName,
            160,
            view.fieldErrors.schoolName,
          )}
          ${field(
            'nssUnitNumber',
            'NSS unit number',
            view.profile.nssUnitNumber,
            40,
            view.fieldErrors.nssUnitNumber,
          )}
          ${field(
            'programmeOfficerName',
            'Programme Officer name',
            view.profile.programmeOfficerName,
            120,
            view.fieldErrors.programmeOfficerName,
          )}
          ${field(
            'reportHeaderNote',
            'Report header note',
            view.profile.reportHeaderNote,
            300,
            view.fieldErrors.reportHeaderNote,
          )}
          <div class="settings-form__actions">
            <md-filled-button
              type="submit"
              data-testid="save-settings"
              ${view.saving ? 'disabled' : ''}
            >
              ${icon('save', { slot: 'icon' })}
              ${view.saving ? 'Saving…' : 'Save profile'}
            </md-filled-button>
            <p
              class="form-status${view.profileError || Object.keys(view.fieldErrors).length > 0 ? ' form-status--error' : ''}"
              data-settings-status
              role="status"
              aria-live="polite"
            >
              ${statusMessage}
            </p>
          </div>
        </form>
      </section>

      <section class="settings-group" aria-labelledby="appearance-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="appearance-heading">Appearance</h2>
        </div>
        <div class="theme-options" role="radiogroup" aria-label="Theme">
          ${themeOption('system', 'System', 'Follow the device setting', 'contrast', view.themeMode)}
          ${themeOption('light', 'Light', 'Always use the light palette', 'lightMode', view.themeMode)}
          ${themeOption('dark', 'Dark', 'Always use the dark palette', 'darkMode', view.themeMode)}
        </div>
      </section>

      <section class="settings-group" aria-labelledby="storage-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="storage-heading">Local storage</h2>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon(view.storage.persisted ? 'database' : 'storage')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">${persistenceTitle(view.storage)}</span>
          </div>
          ${
            view.storage.supported && view.storage.persisted !== true
              ? `<md-outlined-button
                  data-action="request-persistent-storage"
                  ${view.storageRequesting ? 'disabled' : ''}
                >
                  ${icon('database', { slot: 'icon' })}
                  ${view.storageRequesting ? 'Requesting…' : 'Request'}
                </md-outlined-button>`
              : ''
          }
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('storage')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">Storage usage</span>
            <span class="settings-row__support" data-storage-usage>${usageText(view.storage)}</span>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('database')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">IndexedDB schema</span>
          </div>
        </div>
      </section>

      <section class="settings-group" aria-labelledby="backup-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="backup-heading">Backup and restore</h2>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('cloudDone')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">Create backup</span>
          </div>
          <md-outlined-button data-action="create-backup" ${view.backup?.busy ? 'disabled' : ''}>
            ${icon('download', { slot: 'icon' })}
            ${view.backup?.busy ? 'Creating…' : 'Create backup'}
          </md-outlined-button>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('cloudOff')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">Restore from a backup file</span>
          </div>
          <label class="field-label" for="backup-file-input">Backup JSON file</label>
          <input
            class="file-field"
            id="backup-file-input"
            type="file"
            accept="application/json,.json"
          />
        </div>
        ${backupPreviewMarkup(view.backup)}
        ${
          view.backup?.status
            ? `<div class="callout callout--${view.backup.status.tone}" role="${
                view.backup.status.tone === 'error' ? 'alert' : 'status'
              }" data-backup-status>
                <span class="callout__icon">${
                  view.backup.status.tone === 'error'
                    ? icon('error')
                    : view.backup.status.tone === 'success'
                      ? icon('checkCircle')
                      : icon('info')
                }</span>
                <div>
                  <p class="callout__body">${escapeHtml(view.backup.status.message)}</p>
                </div>
              </div>`
            : ''
        }
      </section>

      <section class="settings-group" aria-labelledby="install-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="install-heading">Install</h2>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon(view.installed ? 'checkCircle' : 'download')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">${installTitle}</span>
            ${installSupport ? `<span class="settings-row__support">${installSupport}</span>` : ''}
          </div>
          ${installAction}
        </div>
      </section>

      <section class="settings-group" aria-labelledby="about-heading">
        <div class="settings-group__header">
          <h2 class="settings-group__title" id="about-heading">About</h2>
        </div>
        <div class="settings-row">
          <span class="settings-row__icon">${icon('info')}</span>
          <div class="settings-row__text">
            <span class="settings-row__title">NSS Officer Desk · v${escapeHtml(view.version)}</span>
          </div>
        </div>
      </section>
    </div>
  `;
}

function backupPreviewMarkup(backup: BackupView | undefined): string {
  const preview = backup?.preview;
  if (!preview) {
    return `
      <div class="settings-row">
        <span class="settings-row__icon">${icon('info')}</span>
        <div class="settings-row__text">
          <span class="settings-row__title">No backup file selected</span>
        </div>
      </div>
    `;
  }

  const counts = BACKUP_TABLE_ORDER.map(
    (key) => `
      <span class="badge badge--muted">${escapeHtml(BACKUP_TABLE_LABELS[key] ?? key)} ${preview.counts[key] ?? 0}</span>`,
  ).join('');

  return `
    <div class="stack-form" data-testid="backup-preview">
      <h3 class="form-title">Restore preview</h3>
      <p class="form-help">File: ${escapeHtml(preview.fileName)}</p>
      <div class="import-summary" data-testid="backup-preview-counts">${counts}</div>
      ${
        preview.integrityErrors.length > 0
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Backup references look broken</p>
                <p class="callout__body">${escapeHtml(preview.integrityErrors[0] ?? 'One or more record references are invalid.')}</p>
              </div>
            </div>`
          : ''
      }
      <div class="form-actions">
        <md-filled-button
          class="button-danger"
          data-action="restore-mode-replace"
          ${backup?.busy ? 'disabled' : ''}
        >
          ${icon('refresh', { slot: 'icon' })}
          Restore with replace
        </md-filled-button>
        <md-outlined-button data-action="restore-mode-merge" ${backup?.busy ? 'disabled' : ''}>
          Restore with merge
        </md-outlined-button>
        <md-text-button data-action="restore-cancel">Cancel</md-text-button>
      </div>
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
