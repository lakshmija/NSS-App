import {
  ACTIVITY_TYPE_LABELS,
  type ActionPlan,
  type ActivityDefinition,
  type AcademicYear,
} from '../../domain/action-plan';
import type { Activity, ActivitySession } from '../../domain/activity';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHourInput, formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import { exportControls } from '../exports/export-controls';

export interface ActivitiesView {
  years: readonly AcademicYear[];
  plans: readonly ActionPlan[];
  definitions: readonly ActivityDefinition[];
  activities: readonly Activity[];
  selectedYear: AcademicYear | null;
  selectedPlan: ActionPlan | null;
  selectedActivityId: string | null;
  selectedActivity: Activity | null;
  sessions: readonly ActivitySession[];
  loading: boolean;
  loadError: string | null;
  fieldErrors: Record<string, string>;
  status: PlanStatusMessage | null;
  saving: boolean;
  creatingActivity: boolean;
  editingActivityId: string | null;
  confirmingDeleteActivityId: string | null;
  archivingActivityId: string | null;
  pendingDeleteSessionId: string | null;
}

function field(
  name: string,
  label: string,
  value: string,
  options: {
    maxLength?: number;
    supportingText?: string;
    error?: string;
    type?: 'text' | 'date';
    inputMode?: 'text' | 'decimal';
    required?: boolean;
  } = {},
): string {
  const supporting = options.supportingText
    ? ` supporting-text="${escapeHtml(options.supportingText)}"`
    : '';
  const error = options.error
    ? ` error error-text="${escapeHtml(options.error)}"`
    : '';
  return `
    <md-outlined-text-field
      class="settings-field"
      name="${name}"
      label="${escapeHtml(label)}"
      value="${escapeHtml(value)}"
      ${options.maxLength ? `maxlength="${options.maxLength}"` : ''}
      ${options.type ? `type="${options.type}"` : ''}
      ${options.inputMode ? `inputmode="${options.inputMode}"` : ''}
      ${options.required ? 'required' : ''}
      ${supporting}
      ${error}
    ></md-outlined-text-field>
  `;
}

function statusCallout(status: PlanStatusMessage | null): string {
  if (!status) return '';
  const role = status.tone === 'error' ? 'alert' : 'status';
  return `
    <div class="callout callout--${status.tone}" role="${role}" data-plan-status>
      <span class="callout__icon">${icon(
        status.tone === 'error'
          ? 'error'
          : status.tone === 'success'
            ? 'checkCircle'
            : 'info',
      )}</span>
      <p class="callout__body">${escapeHtml(status.message)}</p>
    </div>
  `;
}

function activityTypeField(
  value: string,
  disabled: boolean,
): string {
  return `
    <label class="field-label" for="activity-type">Activity type</label>
    <select
      class="select-field"
      id="activity-type"
      name="activityType"
      ${disabled ? 'disabled' : ''}
    >
      ${['orientation', 'community_service', 'campus_activities']
        .map(
          (type) =>
            `<option value="${type}" ${value === type ? 'selected' : ''}>${ACTIVITY_TYPE_LABELS[type as keyof typeof ACTIVITY_TYPE_LABELS]}</option>`,
        )
        .join('')}
    </select>
  `;
}

function activityForm(view: ActivitiesView, editing: Activity | null): string {
  const formName = editing ? 'edit-activity' : 'create-activity';
  const parentValue = editing?.parentActivityId ?? '';
  const definitionValue = editing?.definitionId ?? '';
  const targetValue = formatMinutesAsHourInput(editing?.targetMinutes ?? null);
  const readOnly = view.selectedYear?.status !== 'active';

  const parentOptions = (view.activities ?? [])
    .filter((activity) => activity.parentActivityId === null)
    .map(
      (activity) =>
        `<option value="${activity.id}" ${parentValue === activity.id ? 'selected' : ''}>${escapeHtml(activity.name)}</option>`,
    )
    .join('');

  const definitionOptions = (view.definitions ?? [])
    .filter(
      (definition) =>
        !editing || definition.actionPlanId === editing.actionPlanId,
    )
    .map(
      (definition) =>
        `<option value="${definition.id}" ${definitionValue === definition.id ? 'selected' : ''}>${escapeHtml(definition.name)}</option>`,
    )
    .join('');

  return `
    <form
      class="stack-form"
      data-plan-form="${formName}"
      ${editing ? `data-activity-id="${editing.id}"` : ''}
      novalidate
    >
      <h3 class="form-title">${editing ? 'Edit recorded activity' : 'Record activity'}</h3>
      ${field('name', 'Activity name', editing?.name ?? '', {
        maxLength: 160,
        required: true,
        error: view.fieldErrors.name,
      })}
      ${activityTypeField(editing?.activityType ?? 'orientation', view.saving || readOnly)}
      ${field('targetHours', 'Target (hours, optional)', targetValue, {
        inputMode: 'decimal',
        supportingText: 'Leave blank for no individual target.',
        error: view.fieldErrors.targetHours,
      })}
      <label class="field-label" for="activity-description">Description (optional)</label>
      <textarea
        class="json-field"
        id="activity-description"
        name="description"
        rows="3"
        spellcheck="false">${escapeHtml(editing?.description ?? '')}</textarea>
      <label class="field-label" for="activity-parent">Parent activity</label>
      <select class="select-field" id="activity-parent" name="parentActivityId">
        <option value="">Main activity (no parent)</option>
        ${parentOptions}
      </select>
      <label class="field-label" for="activity-definition">Plan line (optional)</label>
      <select class="select-field" id="activity-definition" name="definitionId">
        <option value="">No plan line</option>
        ${definitionOptions}
      </select>
      <p class="form-help">
        A subactivity must be attached to a main activity; subactivities cannot
        have children. Parent and child sessions both count toward activity
        hours.
      </p>
      <div class="form-actions">
        <md-filled-button type="submit" data-testid="save-activity" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : editing ? 'Save activity' : 'Record activity'}
        </md-filled-button>
        <md-text-button type="button" data-plan-action="${editing ? 'cancel-edit-activity' : 'cancel-add-activity'}">
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function activityCard(view: ActivitiesView, activity: Activity): string {
  const children = (view.activities ?? []).filter(
    (child) => child.parentActivityId === activity.id,
  );
  const sessions = (view.sessions ?? []).filter(
    (session) => session.activityId === activity.id,
  );
  const totalMinutes = sessions.reduce((sum, session) => sum + session.minutes, 0);
  const archived = activity.status === 'archived';
  const editable =
    !archived && activity.source !== 'prescribed' && view.selectedYear?.status === 'active';

  return `
    <article class="definition-card" data-testid="activity-card" data-activity-id="${activity.id}">
      <div class="definition-card__head">
        <span class="badge ${activity.source === 'custom' ? 'badge--custom' : 'badge--prescribed'}">
          ${activity.source === 'custom' ? 'Custom' : 'Prescribed'}
        </span>
        ${archived ? `<span class="badge badge--muted">Archived</span>` : ''}
        ${activity.source === 'prescribed' ? `<span class="definition-card__lock">${icon('lock', 'icon--sm')} Read-only</span>` : ''}
      </div>
      <h3 class="definition-card__title">${escapeHtml(activity.name)}</h3>
      <p class="definition-card__type">${ACTIVITY_TYPE_LABELS[activity.activityType]}</p>
      ${activity.description ? `<p class="definition-card__body">${escapeHtml(activity.description)}</p>` : ''}
      <p class="definition-card__target">
        ${activity.parentActivityId ? 'Subactivity' : 'Main activity'}
        ${activity.targetMinutes === null ? '' : ` · Target ${formatMinutesAsHours(activity.targetMinutes)}`}
      </p>
      <p class="definition-card__support">
        ${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} · ${formatMinutesAsHours(totalMinutes)} total
      </p>
      ${sessions.length > 0 ? `<div class="activity-sessions">${sessions
        .slice()
        .sort((left, right) => left.date.localeCompare(right.date))
        .map(
          (session) => `
        <div class="activity-session">
          <span>${formatDateOnly(session.date)}</span>
          <span class="activity-session__end">
            <span>${formatMinutesAsHours(session.minutes)}</span>
            ${editable ? `<md-text-button data-plan-action="start-delete-session" data-session-id="${session.id}">Delete</md-text-button>` : ''}
          </span>
        </div>
        ${
          editable && view.pendingDeleteSessionId === session.id
            ? `<div class="confirm-card" role="alert">
                <p class="confirm-card__text">
                  Delete the ${formatDateOnly(session.date)} session? Any
                  attendance recorded for this session is removed with it.
                </p>
                <div class="confirm-card__actions">
                  <md-filled-button class="button-danger" data-plan-action="confirm-delete-session">
                    Delete session
                  </md-filled-button>
                  <md-text-button data-plan-action="cancel-delete-session">Cancel</md-text-button>
                </div>
              </div>`
            : ''
        }`,
        )
        .join('')}</div>` : ''}
      ${
        editable
          ? `<details class="session-disclosure">
              <summary>Record a session</summary>
              <form class="stack-form" data-plan-form="save-session" data-activity-id="${activity.id}">
                ${field('sessionDate', 'Session date', '', {
                  type: 'date',
                  required: true,
                  error: view.fieldErrors.sessionDate,
                })}
                ${field('sessionHours', 'Duration in hours', '', {
                  inputMode: 'decimal',
                  required: true,
                  supportingText: 'Stored as whole minutes. Parent and child sessions both count.',
                  error: view.fieldErrors.sessionHours,
                })}
                <div class="form-actions">
                  <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
                    ${icon('save', { slot: 'icon' })}
                    ${view.saving ? 'Saving…' : 'Save session'}
                  </md-filled-button>
                </div>
              </form>
            </details>`
          : ''
      }
      <div class="definition-card__actions">
        ${editable ? `
          <md-text-button data-plan-action="start-edit-activity" data-activity-id="${activity.id}">
            Edit
          </md-text-button>
          <md-text-button data-plan-action="start-archive-activity" data-activity-id="${activity.id}">
            Archive
          </md-text-button>
          <md-text-button class="button-danger" data-plan-action="start-delete-activity" data-activity-id="${activity.id}">
            ${icon('delete', { slot: 'icon' })}
            Delete
          </md-text-button>
        ` : ''}
      </div>
      ${view.confirmingDeleteActivityId === activity.id ? `
        <div class="confirm-card" role="alert">
          <p class="confirm-card__text">
            Delete ${escapeHtml(activity.name)}${children.length > 0 ? ' and its subactivities' : ''}?
            Linked sessions will be removed with it.
          </p>
          <div class="confirm-card__actions">
            <md-filled-button class="button-danger" data-plan-action="confirm-delete-activity" data-activity-id="${activity.id}">
              Delete activity
            </md-filled-button>
            <md-text-button data-plan-action="cancel-delete-activity">Cancel</md-text-button>
          </div>
        </div>
      ` : ''}
      ${view.editingActivityId === activity.id ? activityForm(view, activity) : ''}
    </article>
  `;
}

export function renderActivities(view: ActivitiesView): string {
  const planActivities = view.activities ?? [];
  const roots = planActivities
    .filter((activity) => activity.parentActivityId === null)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const register = roots.length
    ? roots
        .map((root) => {
          const children = planActivities
            .filter((child) => child.parentActivityId === root.id)
            .sort((left, right) => left.sortOrder - right.sortOrder);
          return `
        <section class="section" aria-labelledby="activity-root-${root.id}">
          <div class="section__header">
            <h2 class="section__title" id="activity-root-${root.id}">
              ${escapeHtml(root.name)}
            </h2>
            <span class="section__meta">
              ${formatMinutesAsHours(
                (view.sessions ?? []).filter((session) => session.activityId === root.id).reduce(
                  (sum, session) => sum + session.minutes,
                  0,
                ),
              )} · ${(view.sessions ?? []).filter((session) => session.activityId === root.id).length} sessions
            </span>
          </div>
          <div class="definition-list">
            ${activityCard(view, root)}
            ${children.map((child) => activityCard(view, child)).join('')}
          </div>
        </section>`;
        })
        .join('')
    : `<div class="empty-inline">No activities recorded yet. Record a main activity to begin.</div>`;

  return `
    <div class="page page--activities" data-testid="activities-page">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">Activities</h1>
          <p class="page-heading__support">
            Main events, two-level subactivities and dated sessions with activity hours.
          </p>
        </div>
        <span class="badge">${planActivities.length} ${planActivities.length === 1 ? 'activity' : 'activities'}</span>
      </header>

      ${
        view.selectedYear
          ? exportControls({
              target: 'activity-register',
              testId: 'activity-register-export',
              help: 'The register includes every stored session and both hierarchy levels.',
            })
          : ''
      }

      ${statusCallout(view.status)}
      ${
        view.loadError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Activity data could not be read</p>
                <p class="callout__body">${escapeHtml(view.loadError)}</p>
              </div>
            </div>`
          : ''
      }
      ${
        view.loading
          ? `<p class="form-help" role="status">Loading activities from this device…</p>`
          : ''
      }

      <section class="section" aria-labelledby="activities-year-heading">
        <div class="section__header">
          <h2 class="section__title" id="activities-year-heading">Academic year</h2>
          <span class="section__meta">Recorded activities roll up into plan hours</span>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">No academic year exists yet. Create one from the action plan first.</div>`
            : `<div class="select-row">
                <label class="field-label" for="activities-year-select">View year</label>
                <select
                  class="select-field"
                  id="activities-year-select"
                  name="selectedYear"
                  data-testid="activities-year-select"
                >
                  ${view.years
                    .map(
                      (year) =>
                        `<option value="${year.id}" ${view.selectedYear?.id === year.id ? 'selected' : ''}>${escapeHtml(year.label)} · ${year.status === 'archived' ? 'archived' : 'active'}</option>`,
                    )
                    .join('')}
                </select>
              </div>`
        }
        ${
          !view.selectedPlan
            ? `<div class="callout callout--error" role="alert">
                <span class="callout__icon">${icon('error')}</span>
                <div>
                  <p class="callout__title">This year has no action plan</p>
                  <p class="callout__body">No plan record was found for this academic year.</p>
                </div>
              </div>`
            : ''
        }
      </section>

      <section class="section" aria-labelledby="activities-register-heading">
        <div class="section__header">
          <div>
            <h2 class="section__title" id="activities-register-heading">Activity register</h2>
            <span class="section__meta">${planActivities.length} ${planActivities.length === 1 ? 'activity' : 'activities'}</span>
          </div>
          <md-outlined-button data-plan-action="start-add-activity" data-testid="start-add-activity">
            ${icon('add', { slot: 'icon' })}
            Add recorded activity
          </md-outlined-button>
        </div>
        ${register}
      </section>

      ${
        view.selectedYear?.status === 'active' && view.selectedPlan !== null && (view.creatingActivity || view.editingActivityId)
          ? activityForm(view, view.activities.find((activity) => activity.id === view.editingActivityId) ?? null)
          : ''
      }

      <footer class="page-footer">
        ${icon('lock')} Parent and child sessions both count toward activity hours.
      </footer>
    </div>
  `;
}
