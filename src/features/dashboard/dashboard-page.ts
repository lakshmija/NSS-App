import { ACTIVITY_TYPE_LABELS } from '../../domain/action-plan';
import type { Progress } from '../../domain/plan-progress';
import {
  isUnitProfileConfigured,
  unitProfileHeading,
  type UnitProfile,
} from '../../domain/settings';
import type { StorageSnapshot } from '../../pwa/storage';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHours } from '../../shared/duration';
import { formatBytes } from '../../shared/format';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import type { DashboardPlanView } from '../action-plan/action-plan-controller';

export interface DashboardView {
  profile: UnitProfile;
  profileError: string | null;
  storage: StorageSnapshot;
  online: boolean;
  offlineReady: boolean;
  version: string;
  plan: DashboardPlanView | null;
  /** True when years exist but none is active (for example after archiving). */
  hasYears: boolean;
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

function planProgressRow(
  label: string,
  progress: Progress,
  breakdown?: { sessionMinutes: number; meetingMinutes: number },
): string {
  const percent =
    progress.targetMinutes > 0
      ? Math.min(
          100,
          Math.round(
            (progress.completedMinutes / progress.targetMinutes) * 100,
          ),
        )
      : 0;
  const summary =
    progress.overTargetMinutes > 0
      ? `Over target by ${formatMinutesAsHours(progress.overTargetMinutes)}`
      : `${formatMinutesAsHours(progress.remainingMinutes)} remaining`;
  const breakdownText =
    breakdown && breakdown.meetingMinutes > 0
      ? `Activity sessions ${formatMinutesAsHours(breakdown.sessionMinutes)} · linked meetings ${formatMinutesAsHours(breakdown.meetingMinutes)}`
      : '';

  return `
    <div class="progress-row">
      <div class="progress-row__head">
        <span class="progress-row__label">${escapeHtml(label)}</span>
        <span class="progress-row__value">
          ${formatMinutesAsHours(progress.completedMinutes)} / ${formatMinutesAsHours(progress.targetMinutes)}
        </span>
      </div>
      <div class="progress-row__bar" role="img" aria-label="${percent}% of target">
        <span style="width: ${percent}%"></span>
      </div>
      <p class="progress-row__meta">${summary}</p>
      ${breakdownText ? `<p class="progress-row__meta" data-testid="progress-breakdown">${breakdownText}</p>` : ''}
    </div>
  `;
}

function renderPlanSection(view: DashboardView): string {
  if (!view.plan) {
    if (view.hasYears) {
      return `
        <section class="section" aria-labelledby="plan-heading">
          <div class="section__header">
            <h2 class="section__title" id="plan-heading">Annual action plan</h2>
            <span class="section__meta">No active year</span>
          </div>
          <div class="callout">
            <span class="callout__icon">${icon('lock')}</span>
            <div>
              <p class="callout__title">No active academic year</p>
              <p class="callout__body">
                Every stored year is archived and read-only. Reopen one for
                correction with a recorded reason, or create a new academic year.
              </p>
              <md-text-button data-route="action-plan">Open action plan</md-text-button>
            </div>
          </div>
        </section>
      `;
    }

    return `
      <section class="section" aria-labelledby="plan-heading">
        <div class="section__header">
          <h2 class="section__title" id="plan-heading">Annual action plan</h2>
          <span class="section__meta">Not started</span>
        </div>
        <div class="callout">
          <span class="callout__icon">${icon('assignment')}</span>
          <div>
            <p class="callout__title">Create your first academic year</p>
            <p class="callout__body">
              Add an explicit academic-year label and dates, then set targets by
              activity type. Prescribed definitions are imported from your
              programme office; the app does not invent them.
            </p>
            <md-text-button data-route="action-plan">Open action plan</md-text-button>
          </div>
        </div>
      </section>
    `;
  }

  const { year, plan, progress } = view.plan;
  const typeBreakdown = (type: 'orientation' | 'community_service' | 'campus_activities') => ({
    sessionMinutes: progress.typeSessionCompleted[type],
    meetingMinutes: progress.typeMeetingCompleted[type],
  });
  return `
    <section class="section" aria-labelledby="plan-heading">
      <div class="section__header">
        <h2 class="section__title" id="plan-heading">Annual plan progress</h2>
        <span class="section__meta">${escapeHtml(year.label)}</span>
      </div>
      <div class="detail-card">
        <span class="detail-card__icon">${icon('assignment')}</span>
        <div class="detail-card__text">
          <p class="detail-card__title">${escapeHtml(year.label)}</p>
          <p class="detail-card__support">
            ${formatDateOnly(year.startDate)} to ${formatDateOnly(year.endDate)}
            ${plan.copiedFromPlanId ? ' · Copied from a prior year' : ''}
          </p>
        </div>
      </div>
      <div class="progress-stack">
        ${planProgressRow(ACTIVITY_TYPE_LABELS.orientation, progress.typeProgress.orientation, typeBreakdown('orientation'))}
        ${planProgressRow(ACTIVITY_TYPE_LABELS.community_service, progress.typeProgress.community_service, typeBreakdown('community_service'))}
        ${planProgressRow(ACTIVITY_TYPE_LABELS.campus_activities, progress.typeProgress.campus_activities, typeBreakdown('campus_activities'))}
      </div>
      ${
        progress.definitionProgress.length > 0
          ? `<div class="section__subheader">
              <h3 class="section__subtitle">Individual targets</h3>
              <span class="section__meta">Prescribed and custom</span>
            </div>
            <div class="definition-progress-list">
              ${progress.definitionProgress
                .map(
                  (item) => `
                  <div class="definition-progress">
                    <div class="definition-progress__head">
                      <span class="badge ${item.definition.source === 'custom' ? 'badge--custom' : 'badge--prescribed'}">
                        ${item.definition.source === 'custom' ? 'Custom' : 'Prescribed'}
                      </span>
                      <span class="definition-progress__name">${escapeHtml(item.definition.name)}</span>
                      <span class="definition-progress__type">${ACTIVITY_TYPE_LABELS[item.definition.activityType]}</span>
                    </div>
                    ${planProgressRow('Target progress', item.progress, item.breakdown)}
                  </div>`,
                )
                .join('')}
            </div>`
          : ''
      }
      <p class="form-help">
        Completed hours come from recorded sessions through the shared domain
        calculation. Session and meeting contributions are labelled separately.
        Activity hours and per-student hours are never combined.
      </p>
      <md-text-button data-route="action-plan">Open action plan</md-text-button>
    </section>
  `;
}

export function renderDashboard(view: DashboardView): string {
  const configured = isUnitProfileConfigured(view.profile);
  const heading = unitProfileHeading(view.profile);

  return `
    <div class="page page--dashboard" data-testid="dashboard-page">
      <section class="hero" aria-labelledby="dashboard-title">
        <span class="hero__shape" aria-hidden="true"></span>
        <span class="hero__eyebrow">${icon('bolt', 'icon--sm')} Local-first action plans · v${escapeHtml(view.version)}</span>
        <h1 class="hero__title" id="dashboard-title">Your NSS records, on your device</h1>
        <p class="hero__body">
          Academic years, annual action plans, recorded activities, students,
          enrolments, attendance, student hours, finance and fundraiser reports are
          stored locally with integer-minute targets, integer paise and protected
          prescribed definitions.
        </p>
        <div class="hero__actions">
          <md-filled-button data-route="settings" data-testid="setup-profile">
            ${icon('person', { slot: 'icon' })}
            ${configured ? 'Edit profile' : 'Set up profile'}
          </md-filled-button>
          <md-text-button data-route="action-plan">Action plan</md-text-button>
          <md-text-button data-route="reports">Reports</md-text-button>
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

      ${renderPlanSection(view)}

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
          <h2 class="section__title" id="modules-heading">Every module is available</h2>
          <span class="section__meta">Local-first by design</span>
        </div>
        <div class="link-list">
          <button class="link-list__item" type="button" data-route="attendance">
            <span class="link-list__icon">${icon('calendarMonth')}</span>
            <span class="link-list__text">
              <span class="link-list__title">Attendance</span>
              <span class="link-list__support">Session and meeting registers</span>
            </span>
            ${icon('chevronRight', 'link-list__chevron')}
          </button>
          <button class="link-list__item" type="button" data-route="finance">
            <span class="link-list__icon">${icon('accountBalanceWallet')}</span>
            <span class="link-list__text">
              <span class="link-list__title">Finance</span>
              <span class="link-list__support">Incoming, outgoing and fundraiser details</span>
            </span>
            ${icon('chevronRight', 'link-list__chevron')}
          </button>
          <button class="link-list__item" type="button" data-route="reports">
            <span class="link-list__icon">${icon('description')}</span>
            <span class="link-list__text">
              <span class="link-list__title">Reports</span>
              <span class="link-list__support">Student hours and attendance</span>
            </span>
            ${icon('chevronRight', 'link-list__chevron')}
          </button>
        </div>
      </section>

      <footer class="page-footer">
        ${icon('lock')} No accounts. No servers. No telemetry.
      </footer>
    </div>
  `;
}
