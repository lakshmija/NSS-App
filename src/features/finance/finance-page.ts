import {
  ACTIVITY_TYPE_LABELS,
  type AcademicYear,
  type ActionPlan,
} from '../../domain/action-plan';
import type { Activity } from '../../domain/activity';
import type {
  AppliedFinanceFilter,
  CorrectionState,
  ExpenseCategory,
  FinancialStatement,
  FinancialStatementFilters,
  FinancialTransaction,
  FundraiserDetail,
  FundraiserReport,
  FundingCategory,
} from '../../domain/finance';
import {
  FUNDING_CATEGORIES,
  FUNDING_CATEGORY_LABELS,
  TRANSACTION_DIRECTION_LABELS,
} from '../../domain/finance';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import {
  formatPaiseAsRupeeInput,
  formatPaiseAsRupees,
} from '../../shared/money';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import { exportControls } from '../exports/export-controls';

export type FinanceTab = 'statement' | 'fundraisers';

export interface FinanceView {
  years: readonly AcademicYear[];
  selectedYear: AcademicYear | null;
  plan: ActionPlan | null;
  activities: readonly Activity[];
  mainActivities: readonly Activity[];
  expenseCategories: readonly ExpenseCategory[];
  activeExpenseCategories: readonly ExpenseCategory[];
  transactions: readonly FinancialTransaction[];
  filters: FinancialStatementFilters;
  appliedFilters: readonly AppliedFinanceFilter[];
  statement: FinancialStatement;
  tab: FinanceTab;
  fundraiserReport: FundraiserReport | null;
  fundraiserActivityOptions: readonly Activity[];
  selectedFundraiserActivityId: string | null;
  loading: boolean;
  loadError: string | null;
  saving: boolean;
  fieldErrors: Record<string, string>;
  status: PlanStatusMessage | null;
  creatingTransaction: boolean;
  correctingTransactionId: string | null;
  creatingExpenseCategory: boolean;
  editingExpenseCategoryId: string | null;
}

function field(
  name: string,
  label: string,
  value: string,
  options: {
    maxLength?: number;
    supportingText?: string;
    error?: string;
    type?: 'text' | 'date' | 'number';
    inputMode?: 'text' | 'decimal' | 'numeric';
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

function textArea(
  name: string,
  label: string,
  value: string,
  error?: string,
): string {
  return `
    <label class="field-label" for="finance-${name}">${escapeHtml(label)}</label>
    <textarea
      class="json-field"
      id="finance-${name}"
      name="${name}"
      rows="3"
      spellcheck="false">${escapeHtml(value)}</textarea>
    ${
      error
        ? `<p class="field-error">${escapeHtml(error)}</p>`
        : ''
    }
  `;
}

function selectOptions(
  choices: readonly { value: string; label: string }[],
  selected: string,
): string {
  return choices
    .map(
      (choice) =>
        `<option value="${escapeHtml(choice.value)}" ${selected === choice.value ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`,
    )
    .join('');
}

function statusCallout(status: PlanStatusMessage | null): string {
  if (!status) return '';
  const role = status.tone === 'error' ? 'alert' : 'status';
  return `
    <div class="callout callout--${status.tone}" role="${role}" data-finance-status>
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

function fundingChoices(includeBlank: boolean): readonly { value: string; label: string }[] {
  const choices = FUNDING_CATEGORIES.map((category) => ({
    value: category,
    label: FUNDING_CATEGORY_LABELS[category],
  }));
  return includeBlank ? [{ value: '', label: 'Not assigned' }, ...choices] : choices;
}

function activityChoices(
  view: FinanceView,
  includeBlank: boolean,
): readonly { value: string; label: string }[] {
  const choices = view.activities.map((activity) => ({
    value: activity.id,
    label: `${activity.parentActivityId === null ? 'Main' : 'Sub'} · ${activity.name}`,
  }));
  return includeBlank
    ? [{ value: '', label: 'Not linked to an event' }, ...choices]
    : choices;
}

function expenseChoices(
  view: FinanceView,
  includeBlank: boolean,
): readonly { value: string; label: string }[] {
  const choices = view.expenseCategories.map((category) => ({
    value: category.id,
    label: category.active ? category.name : `${category.name} (inactive)`,
  }));
  return includeBlank
    ? [{ value: '', label: 'No expense category' }, ...choices]
    : choices;
}

function transactionForm(
  view: FinanceView,
  options: {
    formName: 'transaction' | 'correction';
    original: FinancialTransaction | null;
  },
): string {
  const original = options.original;
  const editing = options.formName === 'correction';
  const readOnlyYear = view.selectedYear?.status !== 'active';
  const dateValue =
    original?.transactionDate ??
    view.selectedYear?.startDate ??
    '';
  const correctionDateValue =
    original?.correctionDate ?? original?.transactionDate ?? dateValue;
  const selectedFunding =
    original?.fundingCategory ?? ('general' satisfies FundingCategory);

  return `
    <form
      class="stack-form"
      data-finance-form="${options.formName}"
      ${original ? `data-transaction-id="${original.id}"` : ''}
      novalidate
    >
      <h3 class="form-title">
        ${editing ? 'Correct posted transaction' : 'Post incoming or outgoing transaction'}
      </h3>
      ${
        editing
          ? `<p class="form-help">
              The original row is kept. Saving posts a reversal and a replacement with
              this reason, date and reference.
            </p>`
          : ''
      }
      <div class="select-row">
        <label class="field-label" for="finance-direction">Direction</label>
        <select class="select-field" id="finance-direction" name="direction">
          ${selectOptions(
            [
              { value: 'incoming', label: 'Incoming' },
              { value: 'outgoing', label: 'Outgoing' },
            ],
            original?.direction ?? 'incoming',
          )}
        </select>
      </div>
      ${field('amount', 'Amount in rupees', formatPaiseAsRupeeInput(original?.amountPaise ?? null), {
        inputMode: 'decimal',
        required: true,
        supportingText: 'Stored as integer paise. Zero and negative amounts are rejected.',
        error: view.fieldErrors.amount,
      })}
      ${field('transactionDate', 'Transaction date', dateValue, {
        type: 'date',
        required: true,
        error: view.fieldErrors.transactionDate,
      })}
      <div class="select-row">
        <label class="field-label" for="finance-funding-category">Funding category</label>
        <select class="select-field" id="finance-funding-category" name="fundingCategory">
          ${selectOptions(fundingChoices(false), selectedFunding)}
        </select>
      </div>
      <div class="select-row">
        <label class="field-label" for="finance-expense-category">Expense category (required for outgoing)</label>
        <select class="select-field" id="finance-expense-category" name="expenseCategoryId">
          ${selectOptions(expenseChoices(view, true), original?.expenseCategoryId ?? '')}
        </select>
        ${view.fieldErrors.expenseCategoryId ? `<p class="field-error">${escapeHtml(view.fieldErrors.expenseCategoryId)}</p>` : ''}
      </div>
      <div class="select-row">
        <label class="field-label" for="finance-activity">Linked event or subactivity (optional)</label>
        <select class="select-field" id="finance-activity" name="activityId">
          ${selectOptions(activityChoices(view, true), original?.activityId ?? '')}
        </select>
      </div>
      ${field('description', 'Description (optional)', original?.description ?? '', {
        maxLength: 500,
        error: view.fieldErrors.description,
      })}
      ${field('referenceNumber', 'Voucher / bill / reference (optional)', original?.referenceNumber ?? '', {
        maxLength: 120,
        error: view.fieldErrors.referenceNumber,
      })}
      ${field('counterparty', 'Payee or received from (optional)', original?.counterparty ?? '', {
        maxLength: 160,
        error: view.fieldErrors.counterparty,
      })}
      ${field('paymentMode', 'Payment mode (optional)', original?.paymentMode ?? '', {
        maxLength: 80,
        supportingText: 'For example cash, UPI, cheque. No bank balance is stored.',
        error: view.fieldErrors.paymentMode,
      })}
      ${textArea('notes', 'Notes (optional)', original?.notes ?? '', view.fieldErrors.notes)}
      ${
        editing
          ? `
            ${field('reason', 'Reason for correction', '', {
              maxLength: 500,
              required: true,
              error: view.fieldErrors.reason,
            })}
            ${field('correctionDate', 'Correction date', correctionDateValue, {
              type: 'date',
              required: true,
              error: view.fieldErrors.correctionDate,
            })}
            ${field('correctionReference', 'Correction reference', '', {
              maxLength: 120,
              required: true,
              error: view.fieldErrors.correctionReference,
            })}
          `
          : ''
      }
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving || readOnlyYear ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : editing ? 'Post correction' : 'Post transaction'}
        </md-filled-button>
        <md-text-button
          type="button"
          data-finance-action="${editing ? 'cancel-correct-transaction' : 'cancel-add-transaction'}"
        >Cancel</md-text-button>
      </div>
    </form>
  `;
}

function stateLabel(state: CorrectionState): string {
  switch (state) {
    case 'corrected':
      return 'Corrected';
    case 'reversal':
      return 'Reversal';
    case 'replacement':
      return 'Replacement';
    case 'adjustment':
      return 'Adjustment';
    default:
      return 'Posted';
  }
}

function transactionRow(
  view: FinanceView,
  transaction: FinancialTransaction,
  state: CorrectionState,
  expenseById: ReadonlyMap<string, ExpenseCategory>,
  activityById: ReadonlyMap<string, Activity>,
): string {
  const readOnly = view.selectedYear?.status !== 'active';
  const income = transaction.direction === 'incoming';
  const activity = transaction.activityId
    ? activityById.get(transaction.activityId)
    : null;
  const expense = transaction.expenseCategoryId
    ? expenseById.get(transaction.expenseCategoryId)
    : null;
  const canCorrect =
    !readOnly &&
    transaction.kind === 'standard' &&
    (state === 'posted' || state === 'replacement');

  return `
    <article
      class="definition-card finance-entry"
      data-testid="finance-entry"
      data-transaction-id="${transaction.id}"
    >
      <div class="definition-card__head">
        <span class="badge ${income ? 'badge--active' : 'badge--muted'}">
          ${TRANSACTION_DIRECTION_LABELS[transaction.direction]}
        </span>
        <span class="badge ${state === 'posted' ? 'badge--active' : 'badge--custom'}">${stateLabel(state)}</span>
        <span class="badge badge--muted">${FUNDING_CATEGORY_LABELS[transaction.fundingCategory]}</span>
        <span class="finance-entry__amount" data-testid="finance-entry-amount">
          ${income ? '+' : '−'}${formatPaiseAsRupees(transaction.amountPaise)}
        </span>
      </div>
      <h3 class="definition-card__title">
        ${escapeHtml(transaction.description || (income ? 'Incoming transaction' : 'Outgoing transaction'))}
      </h3>
      <p class="definition-card__support">
        ${formatDateOnly(transaction.transactionDate)}
        ${activity ? ` · ${escapeHtml(activity.name)}` : ''}
        ${expense ? ` · ${escapeHtml(expense.name)}` : ''}
      </p>
      ${
        transaction.referenceNumber || transaction.counterparty || transaction.paymentMode
          ? `<p class="definition-card__body">
              ${transaction.counterparty ? `Counterparty: ${escapeHtml(transaction.counterparty)}` : ''}
              ${transaction.referenceNumber ? ` · Ref: ${escapeHtml(transaction.referenceNumber)}` : ''}
              ${transaction.paymentMode ? ` · Mode: ${escapeHtml(transaction.paymentMode)}` : ''}
            </p>`
          : ''
      }
      ${transaction.notes ? `<p class="definition-card__body">${escapeHtml(transaction.notes)}</p>` : ''}
      ${
        transaction.correctionReason
          ? `<p class="form-help">
              Reason: ${escapeHtml(transaction.correctionReason)}
              ${transaction.correctionDate ? ` · ${formatDateOnly(transaction.correctionDate)}` : ''}
              ${transaction.correctionReference ? ` · Ref ${escapeHtml(transaction.correctionReference)}` : ''}
            </p>`
          : ''
      }
      ${
        transaction.reversesTransactionId
          ? `<p class="form-help">Reverses transaction ${escapeHtml(transaction.reversesTransactionId)}.</p>`
          : ''
      }
      ${
        transaction.replacementForTransactionId
          ? `<p class="form-help">Replacement for transaction ${escapeHtml(transaction.replacementForTransactionId)}.</p>`
          : ''
      }
      ${
        canCorrect
          ? `<div class="definition-card__actions">
              <md-text-button
                data-finance-action="start-correct-transaction"
                data-transaction-id="${transaction.id}"
              >Correct</md-text-button>
            </div>`
          : ''
      }
      ${
        view.correctingTransactionId === transaction.id
          ? transactionForm(view, { formName: 'correction', original: transaction })
          : ''
      }
    </article>
  `;
}

function appliedFilters(view: FinanceView): string {
  if (view.appliedFilters.length === 0) {
    return `<p class="form-help" data-testid="finance-applied-filters">No financial filters are applied.</p>`;
  }
  return `
    <div class="attendance-counts" data-testid="finance-applied-filters">
      ${view.appliedFilters
        .map((filter) => {
          const value =
            filter.key === 'from' || filter.key === 'to'
              ? formatDateOnly(filter.value)
              : filter.value;
          return `<span class="badge badge--muted">${escapeHtml(filter.label)}: ${escapeHtml(value)}</span>`;
        })
        .join('')}
    </div>
  `;
}

function statementTotals(view: FinanceView): string {
  const totals = view.statement.totals;
  return `
    <div class="stat-grid" data-testid="finance-totals">
      <div class="stat-card">
        <span class="stat-card__value">${formatPaiseAsRupees(totals.incomingPaise)}</span>
        <span class="stat-card__label">Total incoming</span>
      </div>
      <div class="stat-card">
        <span class="stat-card__value">${formatPaiseAsRupees(totals.outgoingPaise)}</span>
        <span class="stat-card__label">Total outgoing</span>
      </div>
      <div class="stat-card stat-card--wide">
        <span class="stat-card__icon">${icon('accountBalanceWallet')}</span>
        <div>
          <p class="stat-card__title">${formatPaiseAsRupees(totals.netFlowPaise)} net recorded flow</p>
          <p class="stat-card__support">
            Recorded incoming minus recorded outgoing. This is not a bank balance,
            opening balance or authoritative account total.
          </p>
        </div>
      </div>
    </div>
    <div class="table-scroll">
      <table class="data-table" data-testid="finance-category-totals">
        <caption class="visually-hidden">Totals by funding category</caption>
        <thead>
          <tr>
            <th scope="col">Funding category</th>
            <th scope="col">Incoming</th>
            <th scope="col">Outgoing</th>
            <th scope="col">Entries</th>
          </tr>
        </thead>
        <tbody>
          ${view.statement.byCategory
            .map(
              (row) => `
              <tr data-testid="finance-category-row">
                <th scope="row">${FUNDING_CATEGORY_LABELS[row.category]}</th>
                <td>${formatPaiseAsRupees(row.incomingPaise)}</td>
                <td>${formatPaiseAsRupees(row.outgoingPaise)}</td>
                <td>${row.entryCount}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function fundingAssignment(view: FinanceView): string {
  if (view.mainActivities.length === 0) {
    return `<div class="empty-inline">No main events exist for this year yet. Record one on the Activities page first.</div>`;
  }
  const readOnly = view.selectedYear?.status !== 'active';
  return `
    <div class="definition-list" data-testid="finance-funding-assignments">
      ${view.mainActivities
        .map((activity) => {
          const childCount = view.activities.filter(
            (child) => child.parentActivityId === activity.id,
          ).length;
          return `
            <article class="definition-card" data-activity-id="${activity.id}">
              <div class="definition-card__head">
                <span class="badge">${ACTIVITY_TYPE_LABELS[activity.activityType]}</span>
                ${activity.status === 'archived' ? `<span class="badge badge--muted">Archived</span>` : ''}
                <span class="badge badge--muted">${childCount} ${childCount === 1 ? 'subactivity' : 'subactivities'}</span>
              </div>
              <h3 class="definition-card__title">${escapeHtml(activity.name)}</h3>
              <div class="select-row">
                <label class="field-label" for="funding-${activity.id}">Funding category</label>
                <select
                  class="select-field"
                  id="funding-${activity.id}"
                  data-finance-funding-category
                  data-activity-id="${activity.id}"
                  ${readOnly ? 'disabled' : ''}
                >
                  ${selectOptions(fundingChoices(true), activity.fundingCategory ?? '')}
                </select>
              </div>
              <p class="form-help">
                Subactivities inherit this category. A linked transaction that uses a
                different category is rejected.
              </p>
            </article>`;
        })
        .join('')}
    </div>
  `;
}

function expenseCategorySection(view: FinanceView): string {
  return `
    <div class="definition-list" data-testid="finance-expense-categories">
      ${view.expenseCategories
        .map(
          (category) => `
          <article class="definition-card" data-expense-category-id="${category.id}">
            <div class="definition-card__head">
              <span class="badge ${category.active ? 'badge--active' : 'badge--muted'}">
                ${category.active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <h3 class="definition-card__title">${escapeHtml(category.name)}</h3>
            ${
              view.editingExpenseCategoryId === category.id
                ? expenseCategoryForm(view, category)
                : `<div class="definition-card__actions">
                    <md-text-button
                      data-finance-action="start-edit-expense-category"
                      data-expense-category-id="${category.id}"
                    >Rename</md-text-button>
                    <md-text-button
                      data-finance-action="toggle-expense-category"
                      data-expense-category-id="${category.id}"
                      data-active="${category.active ? 'false' : 'true'}"
                    >${category.active ? 'Deactivate' : 'Reactivate'}</md-text-button>
                  </div>`
            }
          </article>`,
        )
        .join('')}
    </div>
    <div class="form-actions">
      <md-outlined-button
        data-finance-action="start-add-expense-category"
        data-testid="start-add-expense-category"
      >
        ${icon('add', { slot: 'icon' })}
        Add expense category
      </md-outlined-button>
    </div>
    ${view.creatingExpenseCategory ? expenseCategoryForm(view, null) : ''}
  `;
}

function expenseCategoryForm(
  view: FinanceView,
  editing: ExpenseCategory | null,
): string {
  return `
    <form class="stack-form" data-finance-form="expense-category" novalidate>
      <h3 class="form-title">${editing ? 'Rename expense category' : 'Add expense category'}</h3>
      ${field('expenseCategoryName', 'Expense category name', editing?.name ?? '', {
        maxLength: 80,
        required: true,
        error: view.fieldErrors.expenseCategoryName,
      })}
      <p class="form-help">
        Renaming keeps the stable category id, so existing entries stay linked.
      </p>
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save category'}
        </md-filled-button>
        <md-text-button type="button" data-finance-action="cancel-expense-category">
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function filterControls(view: FinanceView): string {
  return `
    <div class="filter-grid">
      <div class="select-row">
        <label class="field-label" for="finance-from-date">From date (optional)</label>
        <input
          class="select-field"
          type="date"
          id="finance-from-date"
          data-finance-filter="fromDate"
          value="${escapeHtml(view.filters.fromDate ?? '')}"
        />
      </div>
      <div class="select-row">
        <label class="field-label" for="finance-to-date">To date (optional)</label>
        <input
          class="select-field"
          type="date"
          id="finance-to-date"
          data-finance-filter="toDate"
          value="${escapeHtml(view.filters.toDate ?? '')}"
        />
      </div>
      <div class="select-row">
        <label class="field-label" for="finance-filter-category">Funding category</label>
        <select class="select-field" id="finance-filter-category" data-finance-filter="fundingCategory">
          ${selectOptions(
            [{ value: '', label: 'All funding categories' }, ...fundingChoices(false)],
            view.filters.fundingCategory ?? '',
          )}
        </select>
      </div>
      <div class="select-row">
        <label class="field-label" for="finance-filter-activity">Main event</label>
        <select class="select-field" id="finance-filter-activity" data-finance-filter="activityId">
          ${selectOptions(
            [
              { value: '', label: 'All main events' },
              ...view.mainActivities.map((activity) => ({
                value: activity.id,
                label: activity.name,
              })),
            ],
            view.filters.activityId ?? '',
          )}
        </select>
      </div>
    </div>
    <div class="form-actions">
      <md-text-button data-finance-action="clear-finance-filters" data-testid="clear-finance-filters">
        Clear filters
      </md-text-button>
    </div>
    ${appliedFilters(view)}
  `;
}

function statementTab(view: FinanceView): string {
  const expenseById = new Map(
    view.expenseCategories.map((category) => [category.id, category]),
  );
  const activityById = new Map(
    view.activities.map((activity) => [activity.id, activity]),
  );
  const readOnly = view.selectedYear?.status !== 'active';

  return `
    <section class="section" aria-labelledby="finance-statement-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="finance-statement-heading">Financial statement</h2>
          <span class="section__meta">${view.statement.totals.entryCount} recorded ${view.statement.totals.entryCount === 1 ? 'entry' : 'entries'}</span>
        </div>
      </div>
      ${statementTotals(view)}
      <p class="form-help">
        Every posted row stays in the statement, including reversals and replacements,
        so corrections net correctly and remain auditable. No opening balance or bank
        balance is stored or shown.
      </p>
    </section>

    <section class="section" aria-labelledby="finance-filters-heading">
      <div class="section__header">
        <h2 class="section__title" id="finance-filters-heading">Statement filters</h2>
        <span class="section__meta">Applied filters are shown explicitly</span>
      </div>
      ${filterControls(view)}
    </section>

    <section class="section" aria-labelledby="finance-entries-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="finance-entries-heading">Itemised entries</h2>
          <span class="section__meta">Incoming and outgoing transactions</span>
        </div>
        <md-outlined-button
          data-finance-action="start-add-transaction"
          data-testid="start-add-transaction"
          ${readOnly ? 'disabled' : ''}
        >
          ${icon('add', { slot: 'icon' })}
          Post transaction
        </md-outlined-button>
      </div>
      ${
        view.creatingTransaction
          ? transactionForm(view, { formName: 'transaction', original: null })
          : ''
      }
      ${
        view.statement.rows.length === 0
          ? `<div class="empty-inline" data-testid="finance-entries-empty">
              No transactions match these filters. Record incoming or outgoing money
              to build the statement.
            </div>`
          : `<div class="definition-list">
              ${view.statement.rows
                .map((row) =>
                  transactionRow(view, row.transaction, row.state, expenseById, activityById),
                )
                .join('')}
            </div>`
      }
    </section>

    <section class="section" aria-labelledby="finance-funding-heading">
      <div class="section__header">
        <h2 class="section__title" id="finance-funding-heading">Event funding categories</h2>
        <span class="section__meta">One category per main event</span>
      </div>
      ${fundingAssignment(view)}
    </section>

    <section class="section" aria-labelledby="finance-expense-heading">
      <div class="section__header">
        <h2 class="section__title" id="finance-expense-heading">Expense categories</h2>
        <span class="section__meta">Editable, stable ids</span>
      </div>
      ${expenseCategorySection(view)}
    </section>
  `;
}

function fundraiserDetailForm(
  view: FinanceView,
  detail: FundraiserDetail | null,
): string {
  return `
    <form class="stack-form" data-finance-form="fundraiser-detail" novalidate>
      <h3 class="form-title">Optional fundraiser details</h3>
      <p class="form-help">
        Every field is optional. Figures are descriptive and are checked only when the
        relevant values are supplied. They never replace ledger income.
      </p>
      ${field('couponsIssued', 'Coupons issued', detail?.couponsIssued === null || detail?.couponsIssued === undefined ? '' : String(detail.couponsIssued), {
        inputMode: 'numeric',
        error: view.fieldErrors.couponsIssued,
      })}
      ${field('couponsSold', 'Coupons sold', detail?.couponsSold === null || detail?.couponsSold === undefined ? '' : String(detail.couponsSold), {
        inputMode: 'numeric',
        error: view.fieldErrors.couponsSold,
      })}
      ${field('couponsReturnedUnsold', 'Coupons returned unsold', detail?.couponsReturnedUnsold === null || detail?.couponsReturnedUnsold === undefined ? '' : String(detail.couponsReturnedUnsold), {
        inputMode: 'numeric',
        error: view.fieldErrors.couponsReturnedUnsold,
      })}
      ${field('ticketPrice', 'Ticket price in rupees', formatPaiseAsRupeeInput(detail?.ticketPricePaise ?? null), {
        inputMode: 'decimal',
        error: view.fieldErrors.ticketPricePaise,
      })}
      ${field('collectionAmount', 'Collection recorded in rupees', formatPaiseAsRupeeInput(detail?.collectionAmountPaise ?? null), {
        inputMode: 'decimal',
        supportingText: 'Descriptive only. Ledger income must be posted as a transaction.',
        error: view.fieldErrors.collectionAmountPaise,
      })}
      ${textArea('fundraiserNotes', 'Fundraiser notes', detail?.notes ?? '', view.fieldErrors.notes)}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving || view.selectedYear?.status !== 'active' ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save fundraiser details'}
        </md-filled-button>
      </div>
    </form>
  `;
}

function fundraiserTab(view: FinanceView): string {
  const report = view.fundraiserReport;
  if (!report) {
    return `
      <section class="section" aria-labelledby="fundraiser-heading">
        <div class="section__header">
          <h2 class="section__title" id="fundraiser-heading">Fundraiser report</h2>
        </div>
        <div class="empty-inline" data-testid="fundraiser-empty">
          No main event exists for this academic year yet. Record one on the Activities
          page to prepare a fundraiser report.
        </div>
      </section>
    `;
  }

  return `
    <section class="section" aria-labelledby="fundraiser-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="fundraiser-heading">Fundraiser report</h2>
          <span class="section__meta">Activities, attendance and linked money</span>
        </div>
      </div>
      <div class="select-row">
        <label class="field-label" for="finance-fundraiser-activity">Main event</label>
        <select
          class="select-field"
          id="finance-fundraiser-activity"
          data-testid="finance-fundraiser-activity"
        >
          ${selectOptions(
            view.fundraiserActivityOptions.map((activity) => ({
              value: activity.id,
              label: activity.name,
            })),
            report.mainActivity.id,
          )}
        </select>
      </div>

      <article class="definition-card" data-testid="fundraiser-report">
        <div class="definition-card__head">
          ${report.activityTypes
            .map(
              (type) =>
                `<span class="badge">${ACTIVITY_TYPE_LABELS[type]}</span>`,
            )
            .join('')}
          <span class="badge badge--muted">${report.sessions.length} ${report.sessions.length === 1 ? 'session' : 'sessions'}</span>
        </div>
        <h3 class="definition-card__title">${escapeHtml(report.mainActivity.name)}</h3>
        <p class="definition-card__support">
          ${report.dates.length === 0 ? 'No session dates recorded' : report.dates.map((date) => formatDateOnly(date)).join(' · ')}
        </p>
        <div class="attendance-counts">
          <span class="badge badge--muted">Main session hours ${formatMinutesAsHours(report.mainMinutes)}</span>
          <span class="badge badge--muted">Subactivity session hours ${formatMinutesAsHours(report.subMinutes)}</span>
          <span class="badge badge--muted">Together ${formatMinutesAsHours(report.totalMinutes)}</span>
        </div>
        <div class="attendance-counts">
          <span class="badge badge--active">${report.presentCount} present marks</span>
          <span class="badge badge--muted">${report.absentCount} absent marks</span>
        </div>
        <div class="stat-grid">
          <div class="stat-card">
            <span class="stat-card__value">${formatPaiseAsRupees(report.incomingPaise)}</span>
            <span class="stat-card__label">Linked incoming</span>
          </div>
          <div class="stat-card">
            <span class="stat-card__value">${formatPaiseAsRupees(report.outgoingPaise)}</span>
            <span class="stat-card__label">Linked outgoing</span>
          </div>
          <div class="stat-card stat-card--wide">
            <span class="stat-card__icon">${icon('volunteerActivism')}</span>
            <div>
              <p class="stat-card__title">${formatPaiseAsRupees(report.netFlowPaise)} net linked flow</p>
              <p class="stat-card__support">
                Derived from ledger rows linked to this event or its subactivities.
              </p>
            </div>
          </div>
        </div>
        ${
          report.expectedPaise === null
            ? ''
            : `<p class="form-help" data-testid="fundraiser-expected">
                Sold coupons × ticket price = ${formatPaiseAsRupees(report.expectedPaise)}.
                This is an expected ticket value only; it is never posted as income.
              </p>`
        }
        ${
          report.quantityIssue
            ? `<div class="callout callout--error" role="alert">
                <span class="callout__icon">${icon('error')}</span>
                <p class="callout__body">${escapeHtml(report.quantityIssue)}</p>
              </div>`
            : ''
        }
        ${
          report.transactions.length === 0
            ? `<p class="form-help">No ledger transactions are linked to this event yet.</p>`
            : `<details class="roster-disclosure">
                <summary>Linked transactions</summary>
                <ul class="check-list">
                  ${report.transactions
                    .map(
                      (transaction) => `
                      <li>
                        ${icon(transaction.direction === 'incoming' ? 'checkCircle' : 'receiptLong', 'icon--sm')}
                        <span>
                          ${formatDateOnly(transaction.transactionDate)} ·
                          ${transaction.direction === 'incoming' ? 'Incoming' : 'Outgoing'} ·
                          ${formatPaiseAsRupees(transaction.amountPaise)} ·
                          ${escapeHtml(transaction.description || 'No description')}
                        </span>
                      </li>`,
                    )
                    .join('')}
                </ul>
              </details>`
        }
      </article>

      ${fundraiserDetailForm(view, report.detail)}
    </section>
  `;
}

export function renderFinance(view: FinanceView): string {
  return `
    <div class="page page--finance" data-testid="finance-page">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">Finance</h1>
          <p class="page-heading__support">
            Incoming and outgoing transactions in integer paise, editable expense
            categories, audit-safe corrections and optional fundraiser details.
          </p>
        </div>
        <span class="badge">M6</span>
      </header>

      ${
        view.tab === 'statement' && view.selectedYear
          ? exportControls({
              target: 'financial-statement',
              testId: 'financial-statement-export',
              help: 'The statement repeats applied filters and labels the difference as net recorded flow, never a bank balance.',
            })
          : view.tab === 'fundraisers' && view.fundraiserReport
            ? exportControls({
                target: 'fundraiser',
                testId: 'fundraiser-export',
                help: 'Fundraiser income comes only from linked ledger entries.',
              })
            : ''
      }

      ${statusCallout(view.status)}
      ${
        view.loadError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Finance data could not be read</p>
                <p class="callout__body">${escapeHtml(view.loadError)}</p>
              </div>
            </div>`
          : ''
      }
      ${
        view.loading
          ? `<p class="form-help" role="status">Loading finance records from this device…</p>`
          : ''
      }

      <section class="section" aria-labelledby="finance-year-heading">
        <div class="section__header">
          <h2 class="section__title" id="finance-year-heading">Academic year</h2>
          <span class="section__meta">Transactions belong to one academic year</span>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">No academic year exists yet. Create one from the action plan first.</div>`
            : `<div class="select-row">
                <label class="field-label" for="finance-year-select">Financial year</label>
                <select class="select-field" id="finance-year-select" data-testid="finance-year-select">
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
          !view.plan && view.selectedYear
            ? `<div class="callout callout--error" role="alert">
                <span class="callout__icon">${icon('error')}</span>
                <p class="callout__body">This year has no action plan record, so event funding categories cannot be assigned.</p>
              </div>`
            : ''
        }
        ${
          view.selectedYear?.status === 'archived'
            ? `<p class="form-help">Archived years are read-only. Reopen the year for correction first.</p>`
            : ''
        }
      </section>

      <div class="tab-bar" role="tablist" aria-label="Finance view">
        <button
          type="button"
          role="tab"
          class="tab-button ${view.tab === 'statement' ? 'tab-button--active' : ''}"
          aria-selected="${view.tab === 'statement'}"
          data-finance-action="tab-statement"
          data-testid="finance-tab-statement"
        >Statement</button>
        <button
          type="button"
          role="tab"
          class="tab-button ${view.tab === 'fundraisers' ? 'tab-button--active' : ''}"
          aria-selected="${view.tab === 'fundraisers'}"
          data-finance-action="tab-fundraisers"
          data-testid="finance-tab-fundraisers"
        >Fundraisers</button>
      </div>

      ${
        view.tab === 'statement'
          ? statementTab(view)
          : fundraiserTab(view)
      }

      <footer class="page-footer">
        ${icon('lock')} Finance records stay in IndexedDB on this device. Incoming and
        outgoing totals are independent of activity and student hours, and the
        difference is recorded flow — never a bank balance.
      </footer>
    </div>
  `;
}
