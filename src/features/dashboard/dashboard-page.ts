import {
  isUnitProfileConfigured,
  unitProfileHeading,
  type UnitProfile,
} from '../../domain/settings';
import type { StorageSnapshot } from '../../pwa/storage';
import { formatBytes } from '../../shared/format';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import { MODULE_PLACEHOLDERS } from '../placeholders/module-placeholders';

export interface DashboardView {
  profile: UnitProfile;
  profileError: string | null;
  storage: StorageSnapshot;
  online: boolean;
  offlineReady: boolean;
  version: string;
}

function offlineSummary(view: DashboardView): string {
  if (view.offlineReady) return 'Ready';
  return view.online ? 'Caching' : 'Online only';
}

function storageSummary(storage: StorageSnapshot): string {
  if (storage.persisted === true) return 'Persistent';
  if (storage.persisted === false) return 'Best effort';
  return storage.supported ? 'Unknown' : 'Unsupported';
}

function storageSupport(storage: StorageSnapshot): string {
  if (storage.usageBytes !== null && storage.quotaBytes !== null) {
    return `${formatBytes(storage.usageBytes)} of ${formatBytes(storage.quotaBytes)} used`;
  }
  if (storage.usageBytes !== null) {
    return `${formatBytes(storage.usageBytes)} used`;
  }
  return 'Quota information unavailable in this browser';
}

export function renderDashboard(view: DashboardView): string {
  const configured = isUnitProfileConfigured(view.profile);
  const heading = unitProfileHeading(view.profile);
  const modules = Object.values(MODULE_PLACEHOLDERS);

  return `
    <div class="page page--dashboard" data-testid="dashboard-page">
      <section class="hero" aria-labelledby="dashboard-title">
        <span class="hero__shape" aria-hidden="true"></span>
        <span class="hero__eyebrow">${icon('bolt', 'icon--sm')} Local-first foundation · v${escapeHtml(view.version)}</span>
        <h1 class="hero__title" id="dashboard-title">Your NSS records, on your device</h1>
        <p class="hero__body">
          The M1 foundation is ready: a typed IndexedDB database, an editable unit
          profile and an offline app shell. Academic-year plans, students and
          finance arrive in later milestones.
        </p>
        <div class="hero__actions">
          <md-filled-button data-route="settings" data-testid="setup-profile">
            ${icon('person', { slot: 'icon' })}
            ${configured ? 'Edit profile' : 'Set up profile'}
          </md-filled-button>
          <md-text-button data-route="action-plan">Action plan</md-text-button>
        </div>
      </section>

      ${
        view.profileError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Stored settings could not be read</p>
                <p class="callout__body">${escapeHtml(view.profileError)}</p>
              </div>
            </div>`
          : !configured
            ? `<div class="callout" data-testid="profile-callout">
                <span class="callout__icon">${icon('badge')}</span>
                <div>
                  <p class="callout__title">Set up your unit profile</p>
                  <p class="callout__body">
                    Add the school name, NSS unit number and Programme Officer
                    name now. These values become report-header defaults.
                  </p>
                  <md-text-button data-route="settings">Open settings</md-text-button>
                </div>
              </div>`
            : ''
      }

      <div class="stat-grid">
        <div class="stat-card">
          <span class="stat-card__value stat-card__value--text">${configured ? 'Ready' : 'Not set'}</span>
          <span class="stat-card__label">Unit profile</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__value stat-card__value--text">${offlineSummary(view)}</span>
          <span class="stat-card__label">Offline shell</span>
        </div>
        <div class="stat-card stat-card--wide">
          <span class="stat-card__icon">${icon(view.storage.persisted ? 'database' : 'storage')}</span>
          <div>
            <p class="stat-card__title">${storageSummary(view.storage)} storage</p>
            <p class="stat-card__support">${storageSupport(view.storage)}</p>
          </div>
        </div>
      </div>

      <section class="section" aria-labelledby="unit-heading">
        <div class="section__header">
          <h2 class="section__title" id="unit-heading">Unit</h2>
          <span class="section__meta">${configured ? 'Configured' : 'Setup needed'}</span>
        </div>
        <div class="detail-card">
          <span class="detail-card__icon">${icon('school')}</span>
          <div class="detail-card__text">
            <p class="detail-card__title">${escapeHtml(heading)}</p>
            <p class="detail-card__support">
              ${
                configured
                  ? `NSS unit ${escapeHtml(view.profile.nssUnitNumber)} · ${escapeHtml(view.profile.programmeOfficerName)}`
                  : 'School, unit number and officer name are stored locally when you save settings.'
              }
            </p>
          </div>
        </div>
      </section>

      <section class="section" aria-labelledby="modules-heading">
        <div class="section__header">
          <h2 class="section__title" id="modules-heading">Planned modules</h2>
          <span class="section__meta">Placeholders</span>
        </div>
        <div class="link-list">
          ${modules
            .map(
              (module) => `
              <button
                class="link-list__item"
                type="button"
                data-route="${module.route}"
              >
                <span class="link-list__icon">${icon(module.icon)}</span>
                <span class="link-list__text">
                  <span class="link-list__title">${module.title}</span>
                  <span class="link-list__support">${module.summary}</span>
                </span>
                <span class="badge">${module.milestone}</span>
                ${icon('chevronRight', 'link-list__chevron')}
              </button>`,
            )
            .join('')}
        </div>
      </section>

      <footer class="page-footer">
        ${icon('lock')} No accounts. No servers. No telemetry.
      </footer>
    </div>
  `;
}
