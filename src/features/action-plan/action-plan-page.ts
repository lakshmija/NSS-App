import {
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_LABELS,
  definitionLockedFor,
  type AcademicYear,
  type ActionPlan,
  type ActivityDefinition,
  type ActivityType,
  type TypeTargets,
} from '../../domain/action-plan';
import type {
  DefinitionProgress,
  PlanProgress,
  Progress,
} from '../../domain/plan-progress';
import { formatDateOnly } from '../../shared/date';
import {
  formatMinutesAsHourInput,
  formatMinutesAsHours,
} from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import { exportControls } from '../exports/export-controls';

export interface PlanStatusMessage {
  tone: 'success' | 'error' | 'info';
  message: string;
}

export interface ActionPlanView {
  years: readonly AcademicYear[];
  plans: readonly ActionPlan[];
  definitions: readonly ActivityDefinition[];
  selectedYear: AcademicYear | null;
  selectedPlan: ActionPlan | null;
  selectedDefinitions: readonly ActivityDefinition[];
  progress: PlanProgress | null;
  loading: boolean;
  loadError: string | null;
  fieldErrors: Record<string, string>;
  status: PlanStatusMessage | null;
  saving: boolean;
  creatingYear: boolean;
  editingYearId: string | null;
  reopeningYearId: string | null;
  confirmingArchiveId: string | null;
  editingDefinitionId: string | null;
  confirmingDeleteDefinitionId: string | null;
  addingCustom: boolean;
  importText: string;
  importOpen: boolean;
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

function progressSummary(progress: Progress): string {
  if (progress.overTargetMinutes > 0) {
    return `Over target by ${formatMinutesAsHours(progress.overTargetMinutes)}`;
  }
  return `${formatMinutesAsHours(progress.remainingMinutes)} remaining`;
}

function progressBar(progress: Progress): number {
  if (progress.targetMinutes <= 0) return 0;
  return Math.min(
    100,
    Math.round((progress.completedMinutes / progress.targetMinutes) * 100),
  );
}

function renderProgressRow(label: string, progress: Progress): string {
  const percent = progressBar(progress);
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
      <p class="progress-row__meta">${progressSummary(progress)}</p>
    </div>
  `;
}

function renderDefinitionProgress(item: DefinitionProgress): string {
  return `
    <div class="definition-progress">
      <div class="definition-progress__head">
        <span class="badge ${item.definition.source === 'custom' ? 'badge--custom' : 'badge--prescribed'}">
          ${item.definition.source === 'custom' ? 'Custom' : 'Prescribed'}
        </span>
        <span class="definition-progress__name">${escapeHtml(item.definition.name)}</span>
        <span class="definition-progress__type">${ACTIVITY_TYPE_LABELS[item.definition.activityType]}</span>
      </div>
      ${renderProgressRow('Target progress', item.progress)}
    </div>
  `;
}

function renderYearCard(
  view: ActionPlanView,
  year: AcademicYear,
  plan: ActionPlan | null,
  definitionCount: number,
): string {
  const archived = year.status === 'archived';
  const editing = view.editingYearId === year.id;
  const reopening = view.reopeningYearId === year.id;
  const confirmingArchive = view.confirmingArchiveId === year.id;

  return `
    <article class="year-card" data-testid="year-card">
      <div class="year-card__head">
        <div>
          <h2 class="year-card__title">${escapeHtml(year.label)}</h2>
          <p class="year-card__dates">
            ${formatDateOnly(year.startDate)} to ${formatDateOnly(year.endDate)}
          </p>
        </div>
        <span class="badge ${archived ? 'badge--muted' : 'badge--active'}">
          ${archived ? 'Archived · read-only' : 'Active'}
        </span>
      </div>
      <p class="year-card__meta">
        ${plan ? `Plan with ${definitionCount} ${definitionCount === 1 ? 'line' : 'lines'}` : 'No plan'}
        ${plan?.copiedFromPlanId ? ' · Copied from a prior year' : ''}
      </p>
      ${
        year.correctionReason
          ? `<p class="year-card__note">Last reopened for correction: ${escapeHtml(year.correctionReason)}</p>`
          : ''
      }

      ${
        editing && !archived
          ? renderEditYearForm(view, year)
          : `<div class="year-card__actions">
              ${
                archived
                  ? `<md-outlined-button data-plan-action="start-reopen-year" data-year-id="${year.id}">
                      ${icon('refresh', { slot: 'icon' })}
                      Reopen for correction
                    </md-outlined-button>`
                  : `<md-text-button data-plan-action="start-edit-year" data-year-id="${year.id}">
                      ${icon('save', { slot: 'icon' })}
                      Edit year
                    </md-text-button>
                    <md-text-button
                      class="button-danger"
                      data-plan-action="start-archive-year"
                      data-year-id="${year.id}"
                    >
                      Archive year
                    </md-text-button>`
              }
            </div>`
      }

      ${
        confirmingArchive
          ? `<div class="confirm-card" role="alert">
              <p class="confirm-card__text">
                Archive ${escapeHtml(year.label)}? Its plan becomes read-only history
                until you explicitly reopen it for correction.
              </p>
              <div class="confirm-card__actions">
                <md-filled-button
                  class="button-danger"
                  data-plan-action="confirm-archive-year"
                  data-year-id="${year.id}"
                >
                  Archive year
                </md-filled-button>
                <md-text-button data-plan-action="cancel-archive-year">Cancel</md-text-button>
              </div>
            </div>`
          : ''
      }

      ${reopening ? renderReopenForm(view, year) : ''}
    </article>
  `;
}

function renderEditYearForm(view: ActionPlanView, year: AcademicYear): string {
  return `
    <form class="stack-form" data-plan-form="edit-year" data-year-id="${year.id}" novalidate>
      ${field('label', 'Academic-year label', year.label, {
        maxLength: 80,
        supportingText: 'For example 2026-27. The label is never inferred.',
        error: fieldError(view.fieldErrors, 'label'),
      })}
      ${field('startDate', 'Start date', year.startDate, {
        type: 'date',
        error: fieldError(view.fieldErrors, 'startDate'),
      })}
      ${field('endDate', 'End date', year.endDate, {
        type: 'date',
        error: fieldError(view.fieldErrors, 'endDate'),
      })}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save year'}
        </md-filled-button>
        <md-text-button type="button" data-plan-action="cancel-edit-year">
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function renderReopenForm(view: ActionPlanView, year: AcademicYear): string {
  return `
    <form class="stack-form" data-plan-form="reopen-year" data-year-id="${year.id}" novalidate>
      <p class="form-help">
        Reopening ${escapeHtml(year.label)} makes it the active year again and archives
        the currently active year. Record why this history is being corrected.
      </p>
      ${field('reason', 'Correction reason', '', {
        maxLength: 300,
        supportingText: 'This reason is stored with the year record.',
        error: fieldError(view.fieldErrors, 'reason'),
      })}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('refresh', { slot: 'icon' })}
          ${view.saving ? 'Reopening…' : 'Reopen year'}
        </md-filled-button>
        <md-text-button type="button" data-plan-action="cancel-reopen-year">
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function renderCreateYearForm(view: ActionPlanView): string {
  return `
    <details class="disclosure" ${view.creatingYear || view.years.length === 0 ? 'open' : ''}>
      <summary class="disclosure__summary">
        ${icon('add', 'icon--sm')}
        Create academic year
      </summary>
      <form
        class="stack-form"
        id="create-year-form"
        data-plan-form="create-year"
        data-testid="create-year-form"
        novalidate
      >
        ${field('label', 'Academic-year label', '', {
          maxLength: 80,
          supportingText: 'Supplied by you, for example 2026-27.',
          error: fieldError(view.fieldErrors, 'label'),
        })}
        ${field('startDate', 'Start date', '', {
          type: 'date',
          error: fieldError(view.fieldErrors, 'startDate'),
        })}
        ${field('endDate', 'End date', '', {
          type: 'date',
          error: fieldError(view.fieldErrors, 'endDate'),
        })}
        <label class="field-label" for="copy-from-year">Copy plan from</label>
        <select class="select-field" id="copy-from-year" name="copyFromYearId">
          <option value="">Start with an empty plan</option>
          ${view.years
            .map(
              (year) =>
                `<option value="${year.id}">${escapeHtml(year.label)} · ${year.status === 'archived' ? 'archived' : 'active'}</option>`,
            )
            .join('')}
        </select>
        <p class="form-help">
          Copying creates independent definitions and targets. The source year is
          never changed. Creating this year archives the currently active year.
        </p>
        <div class="form-actions">
          <md-filled-button
            type="submit"
            data-testid="create-year-submit"
            ${view.saving ? 'disabled' : ''}
          >
            ${icon('add', { slot: 'icon' })}
            ${view.saving ? 'Creating…' : 'Create year'}
          </md-filled-button>
        </div>
      </form>
    </details>
  `;
}

function targetField(
  view: ActionPlanView,
  type: ActivityType,
  targets: TypeTargets,
  disabled: boolean,
): string {
  return field(type, `${ACTIVITY_TYPE_LABELS[type]} target (hours)`, formatMinutesAsHourInput(targets[type]), {
    inputMode: 'decimal',
    supportingText: 'Decimal hours, rounded to whole minutes when saved.',
    error: fieldError(view.fieldErrors, type),
    required: true,
  }).replace(
    '<md-outlined-text-field',
    `<md-outlined-text-field ${disabled ? 'disabled' : ''}`,
  );
}

function renderTargetsSection(
  view: ActionPlanView,
  plan: ActionPlan,
  editable: boolean,
): string {
  const progress = view.progress;
  return `
    <section class="section" aria-labelledby="targets-heading">
      <div class="section__header">
        <h2 class="section__title" id="targets-heading">Plan progress</h2>
        <span class="section__meta">${editable ? 'Editable targets' : 'Read-only targets'}</span>
      </div>
      <div class="progress-stack">
        ${renderProgressRow(ACTIVITY_TYPE_LABELS.orientation, progress?.typeProgress.orientation ?? emptyProgress(plan.typeTargets.orientation))}
        ${renderProgressRow(ACTIVITY_TYPE_LABELS.community_service, progress?.typeProgress.community_service ?? emptyProgress(plan.typeTargets.community_service))}
        ${renderProgressRow(ACTIVITY_TYPE_LABELS.campus_activities, progress?.typeProgress.campus_activities ?? emptyProgress(plan.typeTargets.campus_activities))}
      </div>
      ${
        editable
          ? `<form
              class="stack-form"
              data-plan-form="type-targets"
              data-testid="type-targets-form"
              novalidate
            >
              <h3 class="form-title">Annual targets by activity type</h3>
              ${targetField(view, 'orientation', plan.typeTargets, view.saving)}
              ${targetField(view, 'community_service', plan.typeTargets, view.saving)}
              ${targetField(view, 'campus_activities', plan.typeTargets, view.saving)}
              <div class="form-actions">
                <md-filled-button
                  type="submit"
                  data-testid="save-type-targets"
                  ${view.saving ? 'disabled' : ''}
                >
                  ${icon('save', { slot: 'icon' })}
                  ${view.saving ? 'Saving…' : 'Save targets'}
                </md-filled-button>
              </div>
            </form>`
          : ''
      }
      <p class="form-help">
        Completed hours come from recorded sessions through the shared domain
        calculation. Session and meeting contributions are labelled separately.
        Activity hours and per-student hours are never combined.
      </p>
      <div class="section__subheader">
        <h3 class="section__subtitle">Individual targets</h3>
        <span class="section__meta">Prescribed and custom</span>
      </div>
      ${
        progress && progress.definitionProgress.length > 0
          ? `<div class="definition-progress-list">
              ${progress.definitionProgress.map(renderDefinitionProgress).join('')}
            </div>`
          : `<div class="empty-inline">No individual targets are set for this plan yet.</div>`
      }
    </section>
  `;
}

function emptyProgress(targetMinutes: number): Progress {
  return {
    targetMinutes,
    completedMinutes: 0,
    remainingMinutes: targetMinutes,
    overTargetMinutes: 0,
  };
}

function customDefinitionForm(
  view: ActionPlanView,
  definition: ActivityDefinition | null,
): string {
  const editing = definition !== null;
  return `
    <form
      class="stack-form"
      data-plan-form="${editing ? 'edit-custom' : 'add-custom'}"
      ${editing ? `data-definition-id="${definition.id}"` : ''}
      data-testid="${editing ? 'edit-custom-form' : 'add-custom-form'}"
      novalidate
    >
      <h3 class="form-title">${editing ? 'Edit custom activity' : 'Add custom activity'}</h3>
      ${field('name', 'Custom activity name', definition?.name ?? '', {
        maxLength: 160,
        error: fieldError(view.fieldErrors, 'name'),
        required: true,
      })}
      <label class="field-label" for="${editing ? 'edit' : 'add'}-activity-type">Activity type</label>
      <select
        class="select-field"
        id="${editing ? 'edit' : 'add'}-activity-type"
        name="activityType"
      >
        ${ACTIVITY_TYPES.map(
          (type) =>
            `<option value="${type}" ${definition?.activityType === type ? 'selected' : ''}>${ACTIVITY_TYPE_LABELS[type]}</option>`,
        ).join('')}
      </select>
      ${field('targetHours', 'Target (hours, optional)', formatMinutesAsHourInput(definition?.targetMinutes ?? null), {
        inputMode: 'decimal',
        supportingText: 'Leave blank for no individual target.',
        error: fieldError(view.fieldErrors, 'targetHours'),
      })}
      ${field('description', 'Description (optional)', definition?.description ?? '', {
        maxLength: 500,
        error: fieldError(view.fieldErrors, 'description'),
      })}
      <p class="form-help">
        Custom activities are visibly labelled, editable and never promoted to
        prescribed status.
      </p>
      <div class="form-actions">
        <md-filled-button
          type="submit"
          data-testid="save-custom-definition"
          ${view.saving ? 'disabled' : ''}
        >
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : editing ? 'Save custom activity' : 'Add custom activity'}
        </md-filled-button>
        <md-text-button
          type="button"
          data-plan-action="${editing ? 'cancel-edit-definition' : 'cancel-add-custom'}"
        >
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function renderDefinition(
  view: ActionPlanView,
  definition: ActivityDefinition,
  editable: boolean,
): string {
  const editing = view.editingDefinitionId === definition.id;
  const confirmingDelete = view.confirmingDeleteDefinitionId === definition.id;
  const locked = definition.locked || definitionLockedFor(definition.source);

  return `
    <article class="definition-card" data-testid="definition-card">
      <div class="definition-card__head">
        <span class="badge ${definition.source === 'custom' ? 'badge--custom' : 'badge--prescribed'}">
          ${definition.source === 'custom' ? 'Custom' : 'Prescribed'}
        </span>
        ${locked ? `<span class="definition-card__lock">${icon('lock', 'icon--sm')} Read-only</span>` : ''}
      </div>
      <h3 class="definition-card__title">${escapeHtml(definition.name)}</h3>
      <p class="definition-card__type">${ACTIVITY_TYPE_LABELS[definition.activityType]}</p>
      ${
        definition.description
          ? `<p class="definition-card__body">${escapeHtml(definition.description)}</p>`
          : ''
      }
      <p class="definition-card__target">
        ${
          definition.targetMinutes === null
            ? 'No individual target'
            : `Target ${formatMinutesAsHours(definition.targetMinutes)}`
        }
      </p>
      ${
        !locked && editable && !editing
          ? `<div class="definition-card__actions">
              <md-text-button data-plan-action="start-edit-definition" data-definition-id="${definition.id}">
                Edit
              </md-text-button>
              <md-text-button
                class="button-danger"
                data-plan-action="start-delete-definition"
                data-definition-id="${definition.id}"
              >
                ${icon('delete', { slot: 'icon' })}
                Delete
              </md-text-button>
            </div>`
          : ''
      }
      ${editing ? customDefinitionForm(view, definition) : ''}
      ${
        confirmingDelete
          ? `<div class="confirm-card" role="alert">
              <p class="confirm-card__text">
                Delete the custom activity “${escapeHtml(definition.name)}”?
                This cannot be undone.
              </p>
              <div class="confirm-card__actions">
                <md-filled-button
                  class="button-danger"
                  data-plan-action="confirm-delete-definition"
                  data-definition-id="${definition.id}"
                >
                  Delete custom activity
                </md-filled-button>
                <md-text-button data-plan-action="cancel-delete-definition">Cancel</md-text-button>
              </div>
            </div>`
          : ''
      }
    </article>
  `;
}

function renderDefinitionsSection(
  view: ActionPlanView,
  definitions: readonly ActivityDefinition[],
  editable: boolean,
): string {
  const editingDefinition = definitions.find(
    (definition) => definition.id === view.editingDefinitionId,
  );
  const editingIsNew = editingDefinition === undefined;

  return `
    <section class="section" aria-labelledby="definitions-heading">
      <div class="section__header">
        <h2 class="section__title" id="definitions-heading">Plan activities</h2>
        <span class="section__meta">${definitions.length} ${definitions.length === 1 ? 'line' : 'lines'}</span>
      </div>
      ${
        definitions.length === 0
          ? `<div class="empty-inline">
              No plan lines yet. Add a custom activity or import the prescribed
              list supplied by your programme office.
            </div>`
          : ACTIVITY_TYPES.map((type) => {
              const items = definitions.filter(
                (definition) => definition.activityType === type,
              );
              return `
                <div class="definition-group">
                  <h3 class="definition-group__title">${ACTIVITY_TYPE_LABELS[type]}</h3>
                  ${
                    items.length === 0
                      ? `<p class="definition-group__empty">No plan lines.</p>`
                      : `<div class="definition-list">
                          ${items.map((definition) => renderDefinition(view, definition, editable)).join('')}
                        </div>`
                  }
                </div>
              `;
            }).join('')
      }
      ${
        editable && view.addingCustom && editingIsNew
          ? customDefinitionForm(view, null)
          : ''
      }
      ${
        editable && !view.addingCustom && editingIsNew
          ? `<div class="form-actions">
              <md-outlined-button
                data-plan-action="start-add-custom"
                data-testid="start-add-custom"
              >
                ${icon('add', { slot: 'icon' })}
                Add custom activity
              </md-outlined-button>
            </div>`
          : ''
      }
    </section>
  `;
}

function renderImportSection(editable: boolean, view: ActionPlanView): string {
  return `
    <details class="disclosure" ${view.importOpen ? 'open' : ''}>
      <summary class="disclosure__summary">
        ${icon('download', 'icon--sm')}
        Import prescribed definitions
      </summary>
      <div class="disclosure__body">
        <p class="form-help">
          Paste or choose a JSON file supplied by your programme office. Imported
          definitions are read-only. Existing keys are skipped and never changed.
          No prescribed definitions or targets are invented by the app.
        </p>
        ${
          editable
            ? `<form
                class="stack-form"
                data-plan-form="import-prescribed"
                data-testid="import-prescribed-form"
                novalidate
              >
                <label class="field-label" for="prescribed-json">Prescribed definitions JSON</label>
                <textarea
                  class="json-field"
                  id="prescribed-json"
                  name="prescribedJson"
                  rows="8"
                  spellcheck="false"
                  aria-describedby="prescribed-format"
                >${escapeHtml(view.importText)}</textarea>
                ${view.fieldErrors.import ? `<p class="field-error" role="alert">${escapeHtml(view.fieldErrors.import)}</p>` : ''}
                <label class="field-label" for="prescribed-file">Or choose a JSON file</label>
                <input class="file-field" id="prescribed-file" type="file" accept="application/json,.json" />
                <div class="format-hint" id="prescribed-format">
                  <p class="format-hint__title">Expected shape</p>
                  <pre class="format-hint__code">{
  "version": 1,
  "definitions": [
    {
      "key": "your-stable-key",
      "name": "Supplied activity name",
      "activityType": "orientation | community_service | campus_activities",
      "targetHours": 0,
      "description": "Optional"
    }
  ]
}</pre>
                </div>
                <div class="form-actions">
                  <md-filled-button
                    type="submit"
                    data-testid="import-prescribed-submit"
                    ${view.saving ? 'disabled' : ''}
                  >
                    ${icon('download', { slot: 'icon' })}
                    ${view.saving ? 'Importing…' : 'Import prescribed definitions'}
                  </md-filled-button>
                </div>
              </form>`
            : `<p class="form-help">Reopen the year for correction before importing.</p>`
        }
      </div>
    </details>
  `;
}

export function renderActionPlan(view: ActionPlanView): string {
  const selectedYear = view.selectedYear;
  const selectedPlan = view.selectedPlan;
  const editable = selectedYear?.status === 'active';
  const selectedDefinitionCount = view.selectedDefinitions.length;

  return `
    <div class="page page--action-plan" data-testid="action-plan-page">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">Action Plan</h1>
          <p class="page-heading__support">
            Academic years, annual targets, prescribed definitions and custom activities.
          </p>
        </div>
        <span class="badge">${view.years.length === 0 ? 'No years' : `${view.years.length} ${view.years.length === 1 ? 'year' : 'years'}`}</span>
      </header>

      ${
        selectedYear && selectedPlan && view.progress
          ? exportControls({
              target: 'annual-progress',
              testId: 'annual-progress-export',
              help: 'The exported progress uses the same plan calculator as this page.',
            })
          : ''
      }

      ${statusCallout(view.status)}
      ${
        view.loadError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Plan data could not be read</p>
                <p class="callout__body">${escapeHtml(view.loadError)}</p>
              </div>
            </div>`
          : ''
      }
      ${
        view.loading
          ? `<p class="form-help" role="status">Loading academic years from this device…</p>`
          : ''
      }

      <section class="section" aria-labelledby="year-heading">
        <div class="section__header">
          <h2 class="section__title" id="year-heading">Academic year</h2>
          <span class="section__meta">Explicit start and end dates</span>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">
                No academic year exists yet. Create one with its supplied label and
                explicit start/end dates.
              </div>`
            : `<div class="select-row">
                <label class="field-label" for="plan-year-select">View year</label>
                <select
                  class="select-field"
                  id="plan-year-select"
                  name="selectedYear"
                  data-testid="plan-year-select"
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
          selectedYear
            ? renderYearCard(
                view,
                selectedYear,
                selectedPlan,
                selectedDefinitionCount,
              )
            : ''
        }
        ${renderCreateYearForm(view)}
      </section>

      ${
        selectedYear && selectedPlan
          ? `
            ${
              !editable
                ? `<div class="callout" role="status">
                    <span class="callout__icon">${icon('lock')}</span>
                    <div>
                      <p class="callout__title">This year is archived</p>
                      <p class="callout__body">
                        Archived years stay readable but cannot be changed. Use
                        Reopen for correction and record a reason to edit it.
                      </p>
                    </div>
                  </div>`
                : ''
            }
            ${renderTargetsSection(view, selectedPlan, editable)}
            ${renderDefinitionsSection(
              view,
              view.selectedDefinitions,
              editable,
            )}
            ${renderImportSection(editable, view)}
          `
          : selectedYear
            ? `<div class="callout callout--error" role="alert">
                <span class="callout__icon">${icon('error')}</span>
                <div>
                  <p class="callout__title">This year has no action plan</p>
                  <p class="callout__body">
                    No plan record was found for ${escapeHtml(selectedYear.label)}. Its
                    stored records may need to be restored from a backup.
                  </p>
                </div>
              </div>`
            : ''
      }

      <footer class="page-footer">
        ${icon('lock')} Plan data stays in IndexedDB on this device.
      </footer>
    </div>
  `;
}
