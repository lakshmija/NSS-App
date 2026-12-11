import type { ActionPlanRepository } from '../../data/action-plan-repository';
import {
  ActivityRepositoryError,
  type ActivityRepository,
} from '../../data/activity-repository';
import type { AttendanceRepository } from '../../data/attendance-repository';
import {
  FinanceRepositoryError,
  type FinanceRepository,
} from '../../data/finance-repository';
import {
  financialTransactionInputSchema,
  fundraiserDetailInputSchema,
  transactionCorrectionInputSchema,
} from '../../data/schemas';
import type { AcademicYear, ActionPlan } from '../../domain/action-plan';
import type { Activity } from '../../domain/activity';
import type { ActivityAttendance } from '../../domain/attendance';
import {
  FUNDING_CATEGORIES,
  buildFinancialStatement,
  buildFundraiserReport,
  describeFinancialFilters,
  emptyFinancialFilters,
  type ExpenseCategory,
  type FinancialTransaction,
  type FinancialTransactionInput,
  type FundingCategory,
  type FundraiserDetail,
} from '../../domain/finance';
import { parseRupeesToPaise } from '../../shared/money';
import { readFormField } from '../../shared/form';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import type { FinanceTab, FinanceView } from './finance-page';

interface FinanceControllerCallbacks {
  onChange: () => void;
}

export type FinanceFilterKey =
  | 'fromDate'
  | 'toDate'
  | 'fundingCategory'
  | 'activityId';

function fieldErrorsFrom(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.join('.');
    if (errors[key] === undefined) errors[key] = issue.message;
  }
  return errors;
}

function errorMessage(error: unknown): string {
  if (error instanceof FinanceRepositoryError) return error.message;
  if (error instanceof ActivityRepositoryError) return error.message;
  return 'The finance change was not saved. IndexedDB may be unavailable or out of space, so nothing was changed.';
}

function isFundingCategory(value: string): value is FundingCategory {
  return (FUNDING_CATEGORIES as readonly string[]).includes(value);
}

/** `null` for blank, `'invalid'` for malformed, otherwise whole paise. */
function parseOptionalPaise(value: string): number | null | 'invalid' {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return parseRupeesToPaise(trimmed, { allowZero: true }) ?? 'invalid';
}

/** `null` for blank, `'invalid'` for malformed, otherwise a whole count. */
function parseOptionalCount(value: string): number | null | 'invalid' {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  const count = Number(trimmed);
  return Number.isSafeInteger(count) && count >= 0 ? count : 'invalid';
}

/**
 * Owns the Finance screen: the immutable incoming/outgoing ledger, editable
 * expense categories, audit-safe corrections, main-event funding categories and
 * optional fundraiser details. Totals come from the shared pure projections in
 * `src/domain/finance`; this controller only loads records, validates form input
 * and holds transient UI state.
 */
export class FinanceController {
  private years: AcademicYear[] = [];
  private plans: ActionPlan[] = [];
  private activities: Activity[] = [];
  private attendance: ActivityAttendance[] = [];
  private expenseCategories: ExpenseCategory[] = [];
  private transactions: FinancialTransaction[] = [];
  private fundraiserDetails: FundraiserDetail[] = [];

  private selectedYearId: string | null = null;
  private filters = emptyFinancialFilters();
  private tab: FinanceTab = 'statement';
  private selectedFundraiserActivityId: string | null = null;

  private loading = false;
  private loadError: string | null = null;
  private saving = false;
  private fieldErrors: Record<string, string> = {};
  private status: PlanStatusMessage | null = null;

  private creatingTransaction = false;
  private correctingTransactionId: string | null = null;
  private creatingExpenseCategory = false;
  private editingExpenseCategoryId: string | null = null;

  constructor(
    private readonly planRepository: ActionPlanRepository,
    private readonly activityRepository: ActivityRepository,
    private readonly attendanceRepository: AttendanceRepository,
    private readonly repository: FinanceRepository,
    private readonly callbacks: FinanceControllerCallbacks,
  ) {}

  async load(): Promise<void> {
    this.loading = true;
    this.loadError = null;
    this.emit();
    try {
      await this.refresh();
    } catch (error) {
      this.loadError = errorMessage(error);
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  view(): FinanceView {
    const selectedYear = this.selectedYear;
    const plan = selectedYear
      ? this.plans.find((item) => item.academicYearId === selectedYear.id) ?? null
      : null;
    const yearActivities = plan
      ? this.activities
          .filter((activity) => activity.actionPlanId === plan.id)
          .slice()
          .sort((left, right) => left.sortOrder - right.sortOrder)
      : [];
    const mainActivities = yearActivities.filter(
      (activity) => activity.parentActivityId === null,
    );
    const yearTransactions = selectedYear
      ? this.transactions.filter(
          (transaction) => transaction.academicYearId === selectedYear.id,
        )
      : [];
    const normalized = this.normalizedFilters(mainActivities);
    const statement = buildFinancialStatement({
      transactions: yearTransactions,
      activities: yearActivities,
      filters: normalized,
    });
    const selectedActivity = normalized.activityId
      ? mainActivities.find((activity) => activity.id === normalized.activityId) ??
        null
      : null;
    const appliedFilters = selectedYear
      ? describeFinancialFilters({
          yearLabel: selectedYear.label,
          filters: normalized,
          activityName: selectedActivity?.name ?? null,
        })
      : [];

    const fundraiserActivity =
      mainActivities.find(
        (activity) => activity.id === this.selectedFundraiserActivityId,
      ) ??
      mainActivities[0] ??
      null;
    const fundraiserReport = fundraiserActivity
      ? buildFundraiserReport({
          mainActivity: fundraiserActivity,
          activities: yearActivities,
          sessions: this.sessionsFor(yearActivities),
          attendance: this.attendance,
          transactions: yearTransactions,
          detail: this.fundraiserDetailFor(fundraiserActivity.id),
        })
      : null;

    return {
      years: this.years,
      selectedYear,
      plan,
      activities: yearActivities,
      mainActivities,
      expenseCategories: this.expenseCategories,
      activeExpenseCategories: this.expenseCategories.filter(
        (category) => category.active,
      ),
      // The whole year's ledger, unfiltered: exports always report the
      // complete current year even when the screen shows a filtered subset.
      transactions: yearTransactions,
      filters: normalized,
      appliedFilters,
      statement,
      tab: this.tab,
      fundraiserReport,
      fundraiserActivityOptions: mainActivities,
      selectedFundraiserActivityId: fundraiserActivity?.id ?? null,
      loading: this.loading,
      loadError: this.loadError,
      saving: this.saving,
      fieldErrors: this.fieldErrors,
      status: this.status,
      creatingTransaction: this.creatingTransaction,
      correctingTransactionId: this.correctingTransactionId,
      creatingExpenseCategory: this.creatingExpenseCategory,
      editingExpenseCategoryId: this.editingExpenseCategoryId,
    };
  }

  selectYear(yearId: string): void {
    if (!this.years.some((year) => year.id === yearId)) return;
    this.selectedYearId = yearId;
    this.filters = emptyFinancialFilters();
    this.selectedFundraiserActivityId = null;
    this.clearTransient();
    this.emit();
  }

  setFilter(key: FinanceFilterKey, value: string): void {
    const trimmed = value.trim();
    if (key === 'fundingCategory') {
      this.filters = {
        ...this.filters,
        fundingCategory:
          trimmed && isFundingCategory(trimmed) ? trimmed : null,
      };
    } else {
      this.filters = { ...this.filters, [key]: trimmed || null };
    }
    this.emit();
  }

  clearFilters(): void {
    this.filters = emptyFinancialFilters();
    this.emit();
  }

  selectTab(tab: FinanceTab): void {
    this.tab = tab;
    this.clearMessages();
    this.emit();
  }

  selectFundraiserActivity(activityId: string): void {
    this.selectedFundraiserActivityId = activityId || null;
    this.clearMessages();
    this.emit();
  }

  async setFundingCategory(
    activityId: string,
    value: string,
  ): Promise<void> {
    const activity = this.activities.find((item) => item.id === activityId);
    if (!activity) return;
    const category = value && isFundingCategory(value) ? value : null;
    this.saving = true;
    this.clearMessages();
    this.emit();
    try {
      await this.activityRepository.setFundingCategory(activityId, category);
      this.activities = await this.activityRepository.listActivities();
      this.status = {
        tone: 'success',
        message:
          category === null
            ? 'Funding category cleared for this main event.'
            : 'Funding category saved on the main event. Subactivities inherit it.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  handleAction(action: string, dataset: DOMStringMap): void {
    const transactionId = dataset.transactionId ?? null;
    const categoryId = dataset.expenseCategoryId ?? null;

    switch (action) {
      case 'tab-statement':
        this.selectTab('statement');
        return;
      case 'tab-fundraisers':
        this.selectTab('fundraisers');
        return;
      case 'start-add-transaction':
        this.creatingTransaction = true;
        this.correctingTransactionId = null;
        this.clearMessages();
        break;
      case 'cancel-add-transaction':
        this.creatingTransaction = false;
        this.clearMessages();
        break;
      case 'start-correct-transaction':
        this.correctingTransactionId = transactionId;
        this.creatingTransaction = false;
        this.clearMessages();
        break;
      case 'cancel-correct-transaction':
        this.correctingTransactionId = null;
        this.clearMessages();
        break;
      case 'start-add-expense-category':
        this.creatingExpenseCategory = true;
        this.editingExpenseCategoryId = null;
        this.clearMessages();
        break;
      case 'start-edit-expense-category':
        this.editingExpenseCategoryId = categoryId;
        this.creatingExpenseCategory = false;
        this.clearMessages();
        break;
      case 'cancel-expense-category':
        this.creatingExpenseCategory = false;
        this.editingExpenseCategoryId = null;
        this.clearMessages();
        break;
      case 'toggle-expense-category':
        if (categoryId) {
          void this.setExpenseCategoryActive(
            categoryId,
            dataset.active === 'true',
          );
        }
        return;
      case 'clear-finance-filters':
        this.clearFilters();
        return;
      default:
        return;
    }
    this.emit();
  }

  async submit(formName: string, form: HTMLFormElement): Promise<void> {
    if (this.saving) return;
    switch (formName) {
      case 'transaction':
        await this.saveTransaction(form);
        return;
      case 'correction':
        await this.saveCorrection(form);
        return;
      case 'expense-category':
        await this.saveExpenseCategory(form);
        return;
      case 'fundraiser-detail':
        await this.saveFundraiserDetail(form);
        return;
      default:
        return;
    }
  }

  private get selectedYear(): AcademicYear | null {
    return this.years.find((year) => year.id === this.selectedYearId) ?? null;
  }

  private allSessions: Awaited<
    ReturnType<ActivityRepository['listSessions']>
  > = [];

  private sessionsFor(activities: readonly Activity[]) {
    const ids = new Set(activities.map((activity) => activity.id));
    return this.allSessions.filter((session) => ids.has(session.activityId));
  }

  private fundraiserDetailFor(activityId: string): FundraiserDetail | null {
    return (
      this.fundraiserDetails.find(
        (detail) => detail.mainActivityId === activityId,
      ) ?? null
    );
  }

  private mainActivitiesForSelectedYear(): Activity[] {
    const year = this.selectedYear;
    const plan = year
      ? this.plans.find((item) => item.academicYearId === year.id) ?? null
      : null;
    if (!plan) return [];
    return this.activities.filter(
      (activity) =>
        activity.actionPlanId === plan.id && activity.parentActivityId === null,
    );
  }

  private normalizedFilters(
    mainActivities: readonly Activity[],
  ) {
    const filters = { ...this.filters };
    if (
      filters.activityId &&
      !mainActivities.some((activity) => activity.id === filters.activityId)
    ) {
      filters.activityId = null;
    }
    if (
      filters.fundingCategory &&
      !isFundingCategory(filters.fundingCategory)
    ) {
      filters.fundingCategory = null;
    }
    return filters;
  }

  private async refresh(preferredYearId?: string): Promise<void> {
    const [
      years,
      plans,
      activities,
      sessions,
      attendance,
      expenseCategories,
      transactions,
      fundraiserDetails,
    ] = await Promise.all([
      this.planRepository.listAcademicYears(),
      this.planRepository.listActionPlans(),
      this.activityRepository.listActivities(),
      this.activityRepository.listSessions(),
      this.attendanceRepository.listActivityAttendance(),
      this.repository.listExpenseCategories(),
      this.repository.listTransactions(),
      this.repository.listFundraiserDetails(),
    ]);

    this.years = years;
    this.plans = plans;
    this.activities = activities;
    this.allSessions = sessions;
    this.attendance = attendance;
    this.expenseCategories = expenseCategories;
    this.transactions = transactions;
    this.fundraiserDetails = fundraiserDetails;

    const preferred =
      preferredYearId && years.some((year) => year.id === preferredYearId)
        ? preferredYearId
        : null;
    const current =
      this.selectedYearId &&
      years.some((year) => year.id === this.selectedYearId)
        ? this.selectedYearId
        : null;
    const active = years.find((year) => year.status === 'active');
    this.selectedYearId =
      preferred ?? current ?? active?.id ?? years[0]?.id ?? null;
  }

  private async reloadAfterChange(): Promise<void> {
    const [transactions, fundraiserDetails, expenseCategories, activities] =
      await Promise.all([
        this.repository.listTransactions(),
        this.repository.listFundraiserDetails(),
        this.repository.listExpenseCategories(),
        this.activityRepository.listActivities(),
      ]);
    this.transactions = transactions;
    this.fundraiserDetails = fundraiserDetails;
    this.expenseCategories = expenseCategories;
    this.activities = activities;
  }

  private readTransactionFields(
    form: HTMLFormElement,
  ): Omit<FinancialTransactionInput, 'academicYearId'> | null {
    const year = this.selectedYear;
    if (!year) {
      this.status = {
        tone: 'error',
        message: 'Choose an academic year before recording a transaction.',
      };
      return null;
    }
    if (year.status !== 'active') {
      this.status = {
        tone: 'error',
        message:
          'Archived academic years are read-only. Reopen the year for correction first.',
      };
      return null;
    }

    const amountPaise = parseRupeesToPaise(readFormField(form, 'amount'));
    if (amountPaise === null) {
      this.fieldErrors = {
        amount:
          'Enter an amount greater than zero in rupees, with up to two decimals.',
      };
      this.status = {
        tone: 'error',
        message: 'Check the highlighted transaction fields and try again.',
      };
      return null;
    }

    const direction = readFormField(form, 'direction');
    const fundingCategory = readFormField(form, 'fundingCategory');

    return {
      direction: direction === 'outgoing' ? 'outgoing' : 'incoming',
      amountPaise,
      transactionDate: readFormField(form, 'transactionDate'),
      fundingCategory: isFundingCategory(fundingCategory)
        ? fundingCategory
        : 'general',
      expenseCategoryId: readFormField(form, 'expenseCategoryId') || null,
      activityId: readFormField(form, 'activityId') || null,
      sessionId: readFormField(form, 'sessionId') || null,
      description: readFormField(form, 'description'),
      referenceNumber: readFormField(form, 'referenceNumber'),
      counterparty: readFormField(form, 'counterparty'),
      paymentMode: readFormField(form, 'paymentMode'),
      notes: readFormField(form, 'notes'),
    };
  }

  private async saveTransaction(form: HTMLFormElement): Promise<void> {
    const fields = this.readTransactionFields(form);
    if (!fields) {
      this.emit();
      return;
    }
    const year = this.selectedYear!;
    const parsed = financialTransactionInputSchema.safeParse({
      ...fields,
      academicYearId: year.id,
    });
    if (!parsed.success) {
      this.fieldErrors = fieldErrorsFrom(parsed.error.issues);
      this.status = {
        tone: 'error',
        message:
          parsed.error.issues[0]?.message ??
          'Check the highlighted transaction fields and try again.',
      };
      this.emit();
      return;
    }

    this.saving = true;
    this.fieldErrors = {};
    this.status = null;
    this.emit();
    try {
      await this.repository.postTransaction(parsed.data);
      await this.reloadAfterChange();
      this.creatingTransaction = false;
      this.status = {
        tone: 'success',
        message:
          'Transaction posted. Posted entries are corrected with a reversal and replacement, never edited or deleted.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveCorrection(form: HTMLFormElement): Promise<void> {
    const originalId = this.correctingTransactionId;
    if (!originalId) return;
    const fields = this.readTransactionFields(form);
    if (!fields) {
      this.emit();
      return;
    }
    const correctionDate = readFormField(form, 'correctionDate');
    const parsed = transactionCorrectionInputSchema.safeParse({
      originalTransactionId: originalId,
      reason: readFormField(form, 'reason'),
      correctionDate,
      correctionReference: readFormField(form, 'correctionReference'),
      replacement: fields,
    });
    if (!parsed.success) {
      this.fieldErrors = fieldErrorsFrom(parsed.error.issues);
      this.status = {
        tone: 'error',
        message:
          parsed.error.issues[0]?.message ??
          'Check the highlighted correction fields and try again.',
      };
      this.emit();
      return;
    }

    this.saving = true;
    this.fieldErrors = {};
    this.status = null;
    this.emit();
    try {
      await this.repository.postCorrection(parsed.data);
      await this.reloadAfterChange();
      this.correctingTransactionId = null;
      this.status = {
        tone: 'success',
        message:
          'Correction posted as a reversal plus replacement. The original entry is retained.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveExpenseCategory(form: HTMLFormElement): Promise<void> {
    const name = readFormField(form, 'expenseCategoryName');
    this.saving = true;
    this.fieldErrors = {};
    this.status = null;
    this.emit();
    try {
      if (this.editingExpenseCategoryId) {
        await this.repository.renameExpenseCategory(
          this.editingExpenseCategoryId,
          { name },
        );
        this.status = { tone: 'success', message: 'Expense category renamed.' };
      } else {
        await this.repository.createExpenseCategory({ name });
        this.status = { tone: 'success', message: 'Expense category added.' };
      }
      this.creatingExpenseCategory = false;
      this.editingExpenseCategoryId = null;
      await this.reloadAfterChange();
    } catch (error) {
      this.fieldErrors = { expenseCategoryName: errorMessage(error) };
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async setExpenseCategoryActive(
    id: string,
    active: boolean,
  ): Promise<void> {
    this.saving = true;
    this.clearMessages();
    this.emit();
    try {
      await this.repository.setExpenseCategoryActive(id, active);
      await this.reloadAfterChange();
      this.status = {
        tone: 'success',
        message: active
          ? 'Expense category reactivated.'
          : 'Expense category deactivated. Existing entries keep their category.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveFundraiserDetail(form: HTMLFormElement): Promise<void> {
    const mainActivities = this.mainActivitiesForSelectedYear();
    const activityId =
      this.selectedFundraiserActivityId &&
      mainActivities.some(
        (activity) => activity.id === this.selectedFundraiserActivityId,
      )
        ? this.selectedFundraiserActivityId
        : mainActivities[0]?.id ?? null;
    if (!activityId) {
      this.status = {
        tone: 'error',
        message: 'Choose a main event before saving fundraiser details.',
      };
      this.emit();
      return;
    }
    const parsedCounts = {
      couponsIssued: parseOptionalCount(readFormField(form, 'couponsIssued')),
      couponsSold: parseOptionalCount(readFormField(form, 'couponsSold')),
      couponsReturnedUnsold: parseOptionalCount(
        readFormField(form, 'couponsReturnedUnsold'),
      ),
    };
    const parsedTicket = parseOptionalPaise(readFormField(form, 'ticketPrice'));
    const parsedCollection = parseOptionalPaise(
      readFormField(form, 'collectionAmount'),
    );
    if (
      parsedCounts.couponsIssued === 'invalid' ||
      parsedCounts.couponsSold === 'invalid' ||
      parsedCounts.couponsReturnedUnsold === 'invalid' ||
      parsedTicket === 'invalid' ||
      parsedCollection === 'invalid'
    ) {
      this.fieldErrors = {
        fundraiser:
          'Enter whole counts and rupee amounts with up to two decimals, or leave the fields blank.',
      };
      this.status = {
        tone: 'error',
        message: 'Check the fundraiser figures and try again.',
      };
      this.emit();
      return;
    }

    const parsed = fundraiserDetailInputSchema.safeParse({
      mainActivityId: activityId,
      couponsIssued: parsedCounts.couponsIssued,
      couponsSold: parsedCounts.couponsSold,
      couponsReturnedUnsold: parsedCounts.couponsReturnedUnsold,
      ticketPricePaise: parsedTicket,
      collectionAmountPaise: parsedCollection,
      notes: readFormField(form, 'fundraiserNotes'),
    });
    if (!parsed.success) {
      this.fieldErrors = fieldErrorsFrom(parsed.error.issues);
      this.status = {
        tone: 'error',
        message:
          parsed.error.issues[0]?.message ??
          'Check the fundraiser figures and try again.',
      };
      this.emit();
      return;
    }

    this.saving = true;
    this.fieldErrors = {};
    this.status = null;
    this.emit();
    try {
      await this.repository.saveFundraiserDetail(parsed.data);
      await this.reloadAfterChange();
      this.status = {
        tone: 'success',
        message:
          'Fundraiser details saved. They remain descriptive and never replace ledger income.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private clearMessages(): void {
    this.fieldErrors = {};
    this.status = null;
  }

  private clearTransient(): void {
    this.clearMessages();
    this.creatingTransaction = false;
    this.correctingTransactionId = null;
    this.creatingExpenseCategory = false;
    this.editingExpenseCategoryId = null;
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
