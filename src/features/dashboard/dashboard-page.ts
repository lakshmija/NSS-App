import { ACTIVITY_TYPE_LABELS } from '../../domain/action-plan';
import type { Activity, ActivitySession } from '../../domain/activity';
import type { Progress } from '../../domain/plan-progress';
import {
  isUnitProfileConfigured,
  type UnitProfile,
} from '../../domain/settings';
import type { StorageSnapshot } from '../../pwa/storage';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import type { DashboardPlanView } from '../action-plan/action-plan-controller';

export interface DashboardView {
  profile: UnitProfile;
  profileError: string | null;
  /** Retained for storage/settings diagnostics elsewhere; not shown on Home. */
  storage?: StorageSnapshot;
  online?: boolean;
  offlineReady?: boolean;
  version?: string;
  plan: DashboardPlanView | null;
  /** True when years exist but none is active (for example after archiving). */
  hasYears: boolean;
  activities?: readonly Activity[];
  sessions?: readonly ActivitySession[];
  studentCount?: number;
}

function progressRow(label: string, progress: Progress): string {
  const percent =
    progress.targetMinutes > 0
      ? Math.min(
          100,
          Math.round(
            (progress.completedMinutes / progress.targetMinutes) * 100,
          ),
        )
      : 0;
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
    </div>
  `;
}

function setupCard(view: DashboardView): string | null {
  if (view.profileError) {
    return `
      <div class="callout callout--error" role="alert">
        <span class="callout__icon">${icon('error')}</span>
        <div>
          <p class="callout__title">Profile could not be read</p>
          <p class="callout__body">${escapeHtml(view.profileError)}</p>
        </div>
      </div>
    `;
  }

  if (!isUnitProfileConfigured(view.profile)) {
    return `
      <section class="section" data-testid="profile-callout">
        <div class="section__header">
          <h2 class="section__title">Set up your profile</h2>
          <span class="section__meta">Step 1 of 3</span>
        </div>
        <md-filled-button data-route="settings" data-testid="setup-profile">
          ${icon('person', { slot: 'icon' })}
          Set up profile
        </md-filled-button>
      </section>
    `;
  }

  if (!view.plan) {
    return `
      <section class="section">
        <div class="section__header">
          <h2 class="section__title">Set up the action plan</h2>
          <span class="section__meta">Step 2 of 3</span>
        </div>
        <md-filled-button data-route="action-plan">
          ${icon('assignment', { slot: 'icon' })}
          Open action plan
        </md-filled-button>
      </section>
    `;
  }

  if ((view.studentCount ?? 0) === 0) {
    return `
      <section class="section">
        <div class="section__header">
          <h2 class="section__title">Add students</h2>
          <span class="section__meta">Step 3 of 3</span>
        </div>
        <md-filled-button data-route="students">
          ${icon('groups', { slot: 'icon' })}
          Open student register
        </md-filled-button>
      </section>
    `;
  }

  return null;
}

function planSection(view: DashboardView): string {
  if (!view.plan) {
    return `
      <section class="section" aria-labelledby="plan-heading">
        <div class="section__header">
          <h2 class="section__title" id="plan-heading">Action plan</h2>
          <span class="section__meta">Not started</span>
        </div>
      </section>
    `;
  }

  const { year, plan, progress } = view.plan;
  return `
    <section class="section" aria-labelledby="plan-heading">
      <div class="section__header">
        <h2 class="section__title" id="plan-heading">Annual plan progress</h2>
        <span class="section__meta">${escapeHtml(year.label)}</span>
      </div>
      <p class="section__lead">${formatDateOnly(year.startDate)} to ${formatDateOnly(year.endDate)}</p>
      <div class="progress-stack">
        ${progressRow(ACTIVITY_TYPE_LABELS.orientation, progress.typeProgress.orientation)}
        ${progressRow(ACTIVITY_TYPE_LABELS.community_service, progress.typeProgress.community_service)}
        ${progressRow(ACTIVITY_TYPE_LABELS.campus_activities, progress.typeProgress.campus_activities)}
      </div>
      ${
        plan.notes.trim()
          ? `<p class="section__support">${escapeHtml(plan.notes)}</p>`
          : ''
      }
    </section>
  `;
}

interface LastSession {
  session: ActivitySession;
  activity: Activity;
}

function lastSession(view: DashboardView): LastSession | null {
  const activities = view.activities ?? [];
  const sessions = view.sessions ?? [];
  const sorted = sessions
    .slice()
    .sort((left, right) => {
      if (left.date !== right.date) return right.date.localeCompare(left.date);
      return right.createdAt.localeCompare(left.createdAt);
    });
  for (const session of sorted) {
    const activity = activities.find((item) => item.id === session.activityId);
    if (activity) return { session, activity };
  }
  return null;
}

function lastActivitySection(view: DashboardView): string {
  const last = lastSession(view);
  if (!last) {
    const activities = view.activities ?? [];
    const latestActivity = activities
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
    if (!latestActivity) {
      return `
        <section class="section" aria-labelledby="last-activity-heading">
          <div class="section__header">
            <h2 class="section__title" id="last-activity-heading">Activities</h2>
            <span class="section__meta">No sessions yet</span>
          </div>
          <md-filled-button data-dashboard-action="add-activity">
            ${icon('add', { slot: 'icon' })}
            Add activity
          </md-filled-button>
        </section>
      `;
    }
    return `
      <section class="section" aria-labelledby="last-activity-heading">
        <div class="section__header">
          <h2 class="section__title" id="last-activity-heading">Last recorded activity</h2>
          <span class="section__meta">${escapeHtml(ACTIVITY_TYPE_LABELS[latestActivity.activityType])}</span>
        </div>
        <div class="detail-card" data-testid="last-activity">
          <span class="detail-card__icon">${icon('eventAvailable')}</span>
          <div class="detail-card__text">
            <p class="detail-card__title">${escapeHtml(latestActivity.name)}</p>
            <p class="detail-card__support">No sessions yet</p>
          </div>
        </div>
        <div class="form-actions">
          <md-outlined-button data-dashboard-action="add-session" data-activity-id="${latestActivity.id}">
            ${icon('add', { slot: 'icon' })}
            Add session
          </md-outlined-button>
        </div>
      </section>
    `;
  }

  return `
    <section class="section" aria-labelledby="last-activity-heading">
      <div class="section__header">
        <h2 class="section__title" id="last-activity-heading">Last recorded activity</h2>
        <span class="section__meta">${escapeHtml(ACTIVITY_TYPE_LABELS[last.activity.activityType])}</span>
      </div>
      <div class="detail-card" data-testid="last-activity">
        <span class="detail-card__icon">${icon('eventAvailable')}</span>
        <div class="detail-card__text">
          <p class="detail-card__title">${escapeHtml(last.activity.name)}</p>
          <p class="detail-card__support">
            ${formatDateOnly(last.session.date)} · ${formatMinutesAsHours(last.session.minutes)}
            ${last.session.description ? ` · ${escapeHtml(last.session.description)}` : ''}
          </p>
        </div>
      </div>
      <div class="form-actions">
        <md-outlined-button data-dashboard-action="add-session" data-activity-id="${last.activity.id}">
          ${icon('add', { slot: 'icon' })}
          Add session
        </md-outlined-button>
        <md-outlined-button data-dashboard-action="edit-session" data-session-id="${last.session.id}">
          ${icon('payments', { slot: 'icon' })}
          Add expense or fund
        </md-outlined-button>
      </div>
    </section>
  `;
}

function addActivitySection(): string {
  return `
    <section class="section" aria-labelledby="new-activity-heading">
      <div class="section__header">
        <h2 class="section__title" id="new-activity-heading">New activity</h2>
      </div>
      <md-outlined-button data-dashboard-action="add-activity" data-testid="dashboard-add-activity">
        ${icon('add', { slot: 'icon' })}
        Add activity
      </md-outlined-button>
    </section>
  `;
}

export function renderDashboard(view: DashboardView): string {
  const setup = setupCard(view);
  return `
    <div class="page page--dashboard" data-testid="dashboard-page">
      <header class="page-heading">
        <h1 class="page-heading__title">Home</h1>
      </header>

      ${setup ?? ''}
      ${planSection(view)}
      ${setup ? '' : lastActivitySection(view)}
      ${setup ? '' : addActivitySection()}
    </div>
  `;
}
