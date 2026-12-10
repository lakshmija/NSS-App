import {
  ACTIVITY_TYPE_LABELS,
  type ActionPlan,
  type ActivityDefinition,
  type AcademicYear,
} from '../../domain/action-plan';
import type { Activity, ActivitySession } from '../../domain/activity';
import {
  type ExpenseCategory,
  type FinancialTransaction,
} from '../../domain/finance';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import { formatDateOnly } from '../../shared/date';
import {
  formatMinutesAsHourInput,
  formatMinutesAsHours,
} from '../../shared/duration';
import { formatPaiseAsRupees } from '../../shared/money';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';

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
  expenseCategories: readonly ExpenseCategory[];
  transactions: readonly FinancialTransaction[];
  editingSessionId: string | null;
  /** Activity whose add-session form is open; only rendered inside that activity's edit page. */
  sessionActivityId: string | null;
  financeActivityId: string | null;
  financeDirection: 'incoming' | 'outgoing' | null;
  loading: boolean;
  loadError: string | null;
  fieldErrors: Record<string, string>;
  status: PlanStatusMessage | null;
  saving: boolean;
  creatingActivity: boolean;
  /**
   * Activity whose dedicated edit page is open, or null when the
   * activities list is shown. The edit page is generated from this stored record
   * and is the only place sessions appear in detail.
   */
  editingActivityId: string | null;
  confirmingDeleteActivityId: string | null;
  archivingActivityId: string | null;
  pendingDeleteSessionId: string | null;
}

function fieldError(
  errors: Record<string, string>,
  key: string,
): string | undefined {
  return errors[key];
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

function activityTypeField(value: string, disabled: boolean): string {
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
  const definitionValue = editing?.definitionId ?? '';
  const targetValue = formatMinutesAsHourInput(editing?.targetMinutes ?? null);
  const readOnly = view.selectedYear?.status !== 'active';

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
      <h3 class="form-title">${editing ? 'Edit activity' : 'New activity'}</h3>
      ${field('name', 'Activity name', editing?.name ?? '', {
        maxLength: 160,
        required: true,
        error: fieldError(view.fieldErrors, 'name'),
      })}
      ${activityTypeField(editing?.activityType ?? 'orientation', view.saving || readOnly)}
      ${field('targetHours', 'Target hours (optional)', targetValue, {
        inputMode: 'decimal',
        error: fieldError(view.fieldErrors, 'targetHours'),
      })}
      <label class="field-label" for="activity-description">Description (optional)</label>
      <textarea
        class="json-field"
        id="activity-description"
        name="description"
        rows="2"
        spellcheck="false">${escapeHtml(editing?.description ?? '')}</textarea>
      <label class="field-label" for="activity-definition">Plan line (optional)</label>
      <select class="select-field" id="activity-definition" name="definitionId">
        <option value="">No plan line</option>
        ${definitionOptions}
      </select>
      <div class="form-actions">
        <md-filled-button type="submit" data-testid="save-activity" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : editing ? 'Save activity' : 'Add activity'}
        </md-filled-button>
        <md-text-button type="button" data-plan-action="${editing ? 'back-to-activities' : 'cancel-add-activity'}">
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function financeRowsForSession(
  view: ActivitiesView,
  sessionId: string,
): FinancialTransaction[] {
  return view.transactions.filter(
    (transaction) =>
      transaction.sessionId === sessionId && transaction.kind === 'standard',
  );
}

function sessionFinance(view: ActivitiesView, session: ActivitySession): string {
  const rows = financeRowsForSession(view, session.id);
  const fund = rows.find(
    (transaction) => transaction.direction === 'incoming',
  );
  const expenses = rows.filter(
    (transaction) => transaction.direction === 'outgoing',
  );
  const categoryName = (id: string | null): string => {
    if (!id) return 'Expense';
    return (
      view.expenseCategories.find((category) => category.id === id)?.name ??
      'Expense'
    );
  };
  const expenseOptions = view.expenseCategories
    .filter((category) => category.active)
    .map(
      (category) =>
        `<option value="${category.id}">${escapeHtml(category.name)}</option>`,
    )
    .join('');

  return `
    <div class="session-finance" data-testid="session-finance">
      ${
        fund
          ? `<p class="session-finance__line">
              <span class="badge badge--active">Fund raised</span>
              <span>${formatPaiseAsRupees(fund.amountPaise)}${fund.description ? ` · ${escapeHtml(fund.description)}` : ''}</span>
            </p>`
          : ''
      }
      ${
        expenses.length > 0
          ? `<div class="session-finance__line">
              <span class="badge badge--muted">Expenses</span>
              <ul class="session-finance__list">
                ${expenses
                  .map(
                    (expense) =>
                      `<li>${formatDateOnly(expense.transactionDate)} · ${escapeHtml(categoryName(expense.expenseCategoryId))} · ${formatPaiseAsRupees(expense.amountPaise)}${expense.description ? ` · ${escapeHtml(expense.description)}` : ''}</li>`,
                  )
                  .join('')}
              </ul>
            </div>`
          : ''
      }
      ${
        fund
          ? ''
          : `<form class="inline-form" data-plan-form="save-session-fund" data-session-id="${session.id}" novalidate>
              <span class="inline-form__label">Fund raised (optional, one per session)</span>
              ${field('financeAmount', 'Amount in rupees', '', {
                inputMode: 'decimal',
                maxLength: 14,
                error: fieldError(view.fieldErrors, 'financeAmount'),
              })}
              ${field('financeDescription', 'Description (optional)', '', {
                maxLength: 200,
              })}
              <md-text-button type="submit" ${view.saving ? 'disabled' : ''}>
                ${icon('payments', { slot: 'icon' })}
                Add fund raised
              </md-text-button>
            </form>`
      }
      <form class="inline-form" data-plan-form="save-session-expense" data-session-id="${session.id}" novalidate>
        <span class="inline-form__label">Add expense (optional)</span>
        ${field('financeAmount', 'Amount in rupees', '', {
          inputMode: 'decimal',
          maxLength: 14,
          error: fieldError(view.fieldErrors, 'financeAmount'),
        })}
        <label class="field-label" for="session-expense-category-${session.id}">Expense type</label>
        <select class="select-field" id="session-expense-category-${session.id}" name="expenseCategoryId">
          ${expenseOptions || `<option value="">No expense category</option>`}
        </select>
        ${field('financeDescription', 'Description (optional)', '', {
          maxLength: 200,
        })}
        <md-text-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('add', { slot: 'icon' })}
          Add expense
        </md-text-button>
      </form>
    </div>
  `;
}

function sessionEditor(view: ActivitiesView, session: ActivitySession): string {
  const activity = view.activities.find(
    (item) => item.id === session.activityId,
  );
  return `
    <div class="session-editor">
      <form class="stack-form" data-plan-form="save-session" data-session-id="${session.id}" data-activity-id="${session.activityId}" novalidate>
        <h4 class="form-title">Edit session</h4>
        ${field('sessionDate', 'Session date', session.date, {
          type: 'date',
          required: true,
          error: fieldError(view.fieldErrors, 'sessionDate'),
        })}
        ${field('sessionHours', 'Duration in hours', formatMinutesAsHourInput(session.minutes), {
          inputMode: 'decimal',
          required: true,
          error: fieldError(view.fieldErrors, 'sessionHours'),
        })}
        <label class="field-label" for="session-description-${session.id}">What happened?</label>
        <textarea
          class="json-field"
          id="session-description-${session.id}"
          name="sessionDescription"
          rows="2"
          maxlength="500"
          spellcheck="false">${escapeHtml(session.description)}</textarea>
        <div class="form-actions">
          <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
            ${icon('save', { slot: 'icon' })}
            ${view.saving ? 'Saving…' : 'Save session'}
          </md-filled-button>
          <md-text-button type="button" data-plan-action="cancel-edit-session">Close</md-text-button>
        </div>
      </form>
      ${activity ? sessionFinance(view, session) : ''}
    </div>
  `;
}

/**
 * One session of the activity whose edit page is open. Sessions are members
 * of an activity, so this detail row is only ever rendered inside that
 * activity's dedicated edit page — never in the activities list.
 */
function sessionRow(
  view: ActivitiesView,
  session: ActivitySession,
  editable: boolean,
): string {
  const editing = view.editingSessionId === session.id;
  const rows = financeRowsForSession(view, session.id);
  const hasMoney = rows.length > 0;

  return `
    <article class="definition-card session-row" data-testid="activity-session-row" data-session-id="${session.id}">
      <div class="definition-card__head">
        <span class="badge badge--muted">${formatMinutesAsHours(session.minutes)}</span>
        ${hasMoney ? `<span class="badge badge--active">${icon('payments', 'icon--sm')} Money</span>` : ''}
      </div>
      <h3 class="definition-card__title">${formatDateOnly(session.date)}</h3>
      <p class="definition-card__body">
        ${session.description ? escapeHtml(session.description) : 'No description'}
      </p>
      ${editing ? sessionEditor(view, session) : ''}
      ${
        editable && !editing
          ? `<div class="definition-card__actions">
              <md-text-button data-plan-action="start-edit-session" data-session-id="${session.id}">
                ${icon('save', { slot: 'icon' })} Edit / finance
              </md-text-button>
              <md-text-button data-attendance-session="${session.id}">
                ${icon('groups', { slot: 'icon' })} Attendance
              </md-text-button>
              <md-text-button class="button-danger" data-plan-action="start-delete-session" data-session-id="${session.id}">
                ${icon('delete', { slot: 'icon' })} Delete
              </md-text-button>
            </div>`
          : ''
      }
      ${
        view.pendingDeleteSessionId === session.id
          ? `<div class="confirm-card" role="alert">
              <p class="confirm-card__text">
                Delete the ${formatDateOnly(session.date)} session? Its attendance
                is removed with it. A session with recorded money cannot be deleted.
              </p>
              <div class="confirm-card__actions">
                <md-filled-button class="button-danger" data-plan-action="confirm-delete-session">
                  Delete session
                </md-filled-button>
                <md-text-button data-plan-action="cancel-delete-session">Cancel</md-text-button>
              </div>
            </div>`
          : ''
      }
    </article>
  `;
}

/**
 * Add-session form for one specific activity. There is deliberately no
 * activity picker: the session is being added inside the activity that is
 * already open, so the owning activity is fixed by the form's
 * `data-activity-id`.
 */
function addSessionForm(view: ActivitiesView, activity: Activity): string {
  return `
    <form class="stack-form" data-plan-form="save-session" data-activity-id="${activity.id}" novalidate>
      <h3 class="form-title">Add session to ${escapeHtml(activity.name)}</h3>
      ${field('sessionDate', 'Session date', '', {
        type: 'date',
        required: true,
        error: fieldError(view.fieldErrors, 'sessionDate'),
      })}
      ${field('sessionHours', 'Duration in hours', '', {
        inputMode: 'decimal',
        required: true,
        error: fieldError(view.fieldErrors, 'sessionHours'),
      })}
      ${field('sessionDescription', 'What happened?', '', {
        maxLength: 500,
      })}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save session'}
        </md-filled-button>
        <md-text-button type="button" data-plan-action="cancel-add-session">Cancel</md-text-button>
      </div>
    </form>
  `;
}

function activityFinanceForm(view: ActivitiesView, activity: Activity): string {
  if (view.financeActivityId !== activity.id || !view.financeDirection) {
    return '';
  }
  const incoming = view.financeDirection === 'incoming';
  const expenseOptions = view.expenseCategories
    .filter((category) => category.active)
    .map(
      (category) =>
        `<option value="${category.id}">${escapeHtml(category.name)}</option>`,
    )
    .join('');
  return `
    <form class="stack-form" data-plan-form="save-activity-finance" data-activity-id="${activity.id}" novalidate>
      <h4 class="form-title">Add money to this activity (optional)</h4>
      <label class="field-label" for="activity-direction-${activity.id}">Direction</label>
      <select class="select-field" id="activity-direction-${activity.id}" name="direction">
        <option value="outgoing" ${incoming ? '' : 'selected'}>Expense</option>
        <option value="incoming" ${incoming ? 'selected' : ''}>Income / fund raised</option>
      </select>
      ${field('financeAmount', 'Amount in rupees', '', {
        inputMode: 'decimal',
        required: true,
        error: fieldError(view.fieldErrors, 'financeAmount'),
      })}
      ${field('financeDate', 'Date', view.selectedYear?.startDate ?? '', {
        type: 'date',
        required: true,
      })}
      <label class="field-label" for="activity-expense-category-${activity.id}">Expense type</label>
      <select class="select-field" id="activity-expense-category-${activity.id}" name="expenseCategoryId">
        <option value="">Not an expense</option>
        ${expenseOptions}
      </select>
      ${field('financeDescription', 'Description (optional)', '', {
        maxLength: 200,
      })}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save'}
        </md-filled-button>
        <md-text-button type="button" data-plan-action="cancel-activity-finance">Cancel</md-text-button>
      </div>
    </form>
  `;
}

function sessionsForActivity(
  view: ActivitiesView,
  activityId: string,
): ActivitySession[] {
  return (view.sessions ?? [])
    .filter((session) => session.activityId === activityId)
    .slice()
    .sort((left, right) => {
      if (left.date !== right.date) return right.date.localeCompare(left.date);
      return right.createdAt.localeCompare(left.createdAt);
    });
}

/**
 * One-line preview for the activities list: the activity's type, how many
 * sessions it has and their total hours. Individual session
 * dates/descriptions are detail and stay on the activity's edit page.
 */
function activityPreview(
  view: ActivitiesView,
  activity: Activity,
): { count: number; minutes: number; support: string } {
  const sessions = sessionsForActivity(view, activity.id);
  const minutes = sessions.reduce((sum, session) => sum + session.minutes, 0);
  const archived = activity.status === 'archived';
  return {
    count: sessions.length,
    minutes,
    support: `${ACTIVITY_TYPE_LABELS[activity.activityType]} · ${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} · ${formatMinutesAsHours(minutes)}${archived ? ' · archived' : ''}`,
  };
}

function pageAlerts(view: ActivitiesView): string {
  return `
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
      ${view.loading ? `<p class="form-help" role="status">Loading activities…</p>` : ''}
  `;
}

function deleteActivityConfirm(view: ActivitiesView, activity: Activity): string {
  if (view.confirmingDeleteActivityId !== activity.id) return '';
  return `
    <div class="confirm-card" role="alert">
      <p class="confirm-card__text">
        Delete ${escapeHtml(activity.name)} and its sessions? Recorded attendance and money for those sessions are removed too.
      </p>
      <div class="confirm-card__actions">
        <md-filled-button class="button-danger" data-plan-action="confirm-delete-activity" data-activity-id="${activity.id}">
          Delete activity
        </md-filled-button>
        <md-text-button data-plan-action="cancel-delete-activity">Cancel</md-text-button>
      </div>
    </div>`;
}

function yearSection(
  view: ActivitiesView,
  totalMinutes: number,
  headingId: string,
): string {
  return `
      <section class="section" aria-labelledby="${headingId}">
        <div class="section__header">
          <h2 class="section__title" id="${headingId}">Academic year</h2>
          <span class="section__meta">${formatMinutesAsHours(totalMinutes)} recorded</span>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">Create an academic year in the action plan first.</div>`
            : `<div class="select-row">
                <label class="field-label" for="activities-year-select">Year</label>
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
      </section>
  `;
}

/**
 * Dedicated edit page for one activity, generated from the stored activity
 * record already in the view. This is the only place its sessions appear in
 * detail and the only place sessions can be added or edited: a session is a
 * member of this activity, so the add/edit forms are scoped to it here.
 */
function renderActivityDetail(
  view: ActivitiesView,
  activity: Activity,
  activeYear: boolean,
): string {
  const editable = activeYear && activity.status === 'active';
  const sessions = sessionsForActivity(view, activity.id);
  const minutes = sessions.reduce((sum, session) => sum + session.minutes, 0);
  const financeOpen = view.financeActivityId === activity.id;
  const addSessionOpen = editable && view.sessionActivityId === activity.id;

  return `
    <div class="page page--activities" data-testid="activities-page">
      <section data-testid="activity-edit-page" data-activity-id="${activity.id}">
        <md-text-button data-plan-action="back-to-activities" data-testid="back-to-activities">
          ${icon('arrowBack', { slot: 'icon' })} Back to activities
        </md-text-button>

        <header class="page-heading">
          <h1 class="page-heading__title">${escapeHtml(activity.name)}</h1>
          <span class="badge">${ACTIVITY_TYPE_LABELS[activity.activityType]}</span>
        </header>
        <p class="section__meta">${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} · ${formatMinutesAsHours(minutes)} recorded for this activity</p>

        ${pageAlerts(view)}
        ${
          !activeYear
            ? `<div class="callout callout--info" role="status">
                <span class="callout__icon">${icon('info')}</span>
                <p class="callout__body">This academic year is archived, so this activity and its sessions are read-only history.</p>
              </div>`
            : ''
        }

        ${
          editable
            ? activityForm(view, activity)
            : `<section class="section" aria-labelledby="activity-summary-heading">
                <div class="section__header">
                  <h2 class="section__title" id="activity-summary-heading">Activity details</h2>
                  <span class="section__meta">${activity.status === 'archived' ? 'archived' : 'read-only'}</span>
                </div>
                <p class="definition-card__body">${activity.description ? escapeHtml(activity.description) : 'No description'}</p>
               ${
                  activity.targetMinutes !== null
                    ? `<p class="section__meta">Target ${formatMinutesAsHours(activity.targetMinutes)}</p>`
                    : ''
                }
              </section>`
        }

        ${
          editable
            ? `<div class="form-actions">
                ${
                  financeOpen
                    ? ''
                    : `<md-outlined-button data-plan-action="start-activity-finance" data-activity-id="${activity.id}" data-finance-direction="outgoing" data-testid="start-activity-finance">
                         ${icon('payments', { slot: 'icon' })} Add money to this activity
                       </md-outlined-button>`
                }
                <md-text-button class="button-danger" data-plan-action="start-delete-activity" data-activity-id="${activity.id}">
                  ${icon('delete', { slot: 'icon' })} Delete activity
                </md-text-button>
              </div>
              ${deleteActivityConfirm(view, activity)}
              ${activityFinanceForm(view, activity)}`
            : ''
        }

        <section class="section" aria-labelledby="activity-sessions-heading">
          <div class="section__header">
            <div>
              <h2 class="section__title" id="activity-sessions-heading">Sessions</h2>
              <span class="section__meta">${sessions.length} recorded</span>
            </div>
            ${
              editable && !addSessionOpen
                ? `<md-filled-button data-plan-action="start-add-session" data-activity-id="${activity.id}" data-testid="start-add-session">
                     ${icon('add', { slot: 'icon' })} Add session
                   </md-filled-button>`
                : ''
            }
          </div>
          ${addSessionOpen ? addSessionForm(view, activity) : ''}
          ${
            sessions.length === 0
              ? `<div class="empty-inline" data-testid="sessions-empty">${editable ? 'No sessions recorded for this activity yet. Add a session to begin.' : 'No sessions recorded for this activity.'}</div>`
              : `<div class="definition-list">${sessions.map((session) => sessionRow(view, session, editable)).join('')}</div>`
          }
        </section>
      </section>
    </div>
  `;
}

export function renderActivities(view: ActivitiesView): string {
  const planActivities = view.activities ?? [];
  const sortedSessions = (view.sessions ?? [])
    .slice()
    .sort((left, right) => {
      if (left.date !== right.date) return right.date.localeCompare(left.date);
      return right.createdAt.localeCompare(left.createdAt);
    });
  const totalMinutes = sortedSessions.reduce(
    (sum, session) => sum + session.minutes,
    0,
  );
  const activeYear = view.selectedYear?.status === 'active';
  // An open activity (editingActivityId) gets its dedicated edit page; a
  // stale id (activity deleted, or another year selected) falls back to
  // the list.
  const openActivity = view.editingActivityId
    ? planActivities.find((activity) => activity.id === view.editingActivityId) ??
      null
    : null;
  if (openActivity) {
    return renderActivityDetail(view, openActivity, activeYear);
  }
  const showActivityForm = activeYear && view.creatingActivity;

  return `
    <div class="page page--activities" data-testid="activities-page">
      <header class="page-heading">
        <h1 class="page-heading__title">Activities</h1>
        <span class="badge">${sortedSessions.length} ${sortedSessions.length === 1 ? 'session' : 'sessions'}</span>
      </header>
      <p class="section__lead">Open an activity to see and edit its sessions.</p>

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
      ${view.loading ? `<p class="form-help" role="status">Loading activities…</p>` : ''}

      ${yearSection(view, totalMinutes, 'activities-year-heading')}

      ${
        activeYear && view.selectedPlan && !view.creatingActivity
          ? `<div class="form-actions">
              <md-outlined-button data-plan-action="start-add-activity" data-testid="start-add-activity">
                ${icon('eventAvailable', { slot: 'icon' })} New activity
              </md-outlined-button>
            </div>`
          : ''
      }

      ${showActivityForm ? activityForm(view, null) : ''}

      ${
        planActivities.length > 0
          ? `<section class="section" aria-labelledby="activity-list-heading">
              <div class="section__header">
                <h2 class="section__title" id="activity-list-heading">All activities</h2>
                <span class="section__meta">${planActivities.length} ${planActivities.length === 1 ? 'activity' : 'activities'}</span>
              </div>
              <div class="link-list" data-testid="activity-list">
                ${planActivities
                  .slice()
                  .sort((left, right) => left.sortOrder - right.sortOrder)
                  .map((activity) => {
                    const preview = activityPreview(view, activity);
                    const canEdit =
                      activity.status !== 'archived' &&
                      view.selectedYear?.status === 'active';
                    return `<div class="link-list__item link-list__item--static" data-testid="activity-row">
                      <span class="link-list__icon">${icon('eventAvailable')}</span>
                      <span class="link-list__text">
                        <span class="link-list__title">${escapeHtml(activity.name)}</span>
                        <span class="link-list__support" data-testid="activity-preview">${escapeHtml(preview.support)}</span>
                      </span>
                      <md-text-button data-plan-action="start-edit-activity" data-activity-id="${activity.id}" data-testid="open-activity">${canEdit ? 'Edit' : 'View'}</md-text-button>
                      ${
                        canEdit
                          ? `<md-text-button class="button-danger" data-plan-action="start-delete-activity" data-activity-id="${activity.id}">Delete</md-text-button>`
                          : ''
                      }
                    </div>
                    ${deleteActivityConfirm(view, activity)}`;
                  })
                  .join('')}
              </div>
            </section>`
          : `<div class="empty-inline" data-testid="activities-empty">No activities yet. Add an activity, then add its sessions inside it.</div>`
      }

      ${
        planActivities.length === 0 && activeYear && view.selectedPlan && !view.creatingActivity
          ? `<md-filled-button data-plan-action="start-add-activity">${icon('add', { slot: 'icon' })} Add activity</md-filled-button>`
          : ''
      }
    </div>
  `;
}
