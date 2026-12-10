import {
  ActionPlanRepositoryError,
  type ActionPlanRepository,
} from '../../data/action-plan-repository';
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
  academicYearInputSchema,
  customDefinitionFieldsSchema,
  typeTargetsSchema,
} from '../../data/schemas';
import {
  ACTIVITY_TYPES,
  emptyTypeTargets,
  type AcademicYear,
  type ActionPlan,
  type ActivityDefinition,
  type CustomDefinitionInput,
  type DefinitionSource,
} from '../../domain/action-plan';
import { type Activity, type ActivitySession } from '../../domain/activity';
import type { Meeting } from '../../domain/attendance';
import type {
  ExpenseCategory,
  FinancialTransaction,
  FundingCategory,
} from '../../domain/finance';
import {
  buildPlanContributions,
  buildPlanProgress,
  type PlanProgress,
} from '../../domain/plan-progress';
import { parseHoursInput } from '../../shared/duration';
import { readFormField } from '../../shared/form';
import { parseRupeesToPaise } from '../../shared/money';
import type { ActivitiesView } from '../../features/activities/activities-page';
import type {
  ActionPlanView,
  PlanStatusMessage,
} from './action-plan-page';

export interface DashboardPlanView {
  year: AcademicYear;
  plan: ActionPlan;
  definitions: readonly ActivityDefinition[];
  progress: PlanProgress;
}

interface ControllerCallbacks {
  onChange: () => void;
}

function fieldErrorsFrom(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && errors[key] === undefined) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

function errorMessage(error: unknown): string {
  if (error instanceof ActionPlanRepositoryError) {
    return error.message;
  }
  if (error instanceof ActivityRepositoryError) {
    return error.message;
  }
  if (error instanceof FinanceRepositoryError) {
    return error.message;
  }
  return 'The change was not saved. IndexedDB may be unavailable or out of space, so nothing was changed.';
}

/**
 * Owns the Action Plan screen state. The shell delegates form submits and
 * `data-plan-action` clicks here so the app element does not accumulate plan
 * business logic.
 */
export class ActionPlanController {
  private years: AcademicYear[] = [];
  private plans: ActionPlan[] = [];
  private definitions: ActivityDefinition[] = [];
  private activities: Activity[] = [];
  private sessions: ActivitySession[] = [];
  private meetings: Meeting[] = [];
  private expenseCategories: ExpenseCategory[] = [];
  private transactions: FinancialTransaction[] = [];
  private selectedYearId: string | null = null;
  private selectedActivityId: string | null = null;

  private loading = false;
  private loadError: string | null = null;
  private fieldErrors: Record<string, string> = {};
  private status: PlanStatusMessage | null = null;
  private saving = false;

  private creatingYear = false;
  private editingYearId: string | null = null;
  private reopeningYearId: string | null = null;
  private confirmingArchiveId: string | null = null;
  private editingDefinitionId: string | null = null;
  private confirmingDeleteDefinitionId: string | null = null;
  private addingCustom = false;
  private importText = '';
  private importOpen = false;
  private creatingActivity = false;
  private editingActivityId: string | null = null;
  private confirmingDeleteActivityId: string | null = null;
  private archivingActivityId: string | null = null;
  private pendingDeleteSessionId: string | null = null;
  private editingSessionId: string | null = null;
  private sessionActivityId: string | null = null;
  private financeActivityId: string | null = null;
  private financeDirection: 'incoming' | 'outgoing' | null = null;

  constructor(
    private readonly repository: ActionPlanRepository,
    private readonly activityRepository: ActivityRepository,
    private readonly attendanceRepository: AttendanceRepository,
    private readonly financeRepository: FinanceRepository,
    private readonly callbacks: ControllerCallbacks,
  ) {}

  async load(): Promise<void> {
    this.loading = true;
    this.loadError = null;
    this.emit();
    try {
      await this.refreshData();
    } catch (error) {
      this.loadError = errorMessage(error);
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  dashboardPlan(): DashboardPlanView | null {
    const year = this.years.find((item) => item.status === 'active');
    if (!year) return null;
    const plan = this.plans.find(
      (item) => item.academicYearId === year.id,
    );
    if (!plan) return null;
    const definitions = this.definitions.filter(
      (definition) => definition.actionPlanId === plan.id,
    );
    const activities = this.activities.filter(
      (activity) => activity.actionPlanId === plan.id,
    );
    const sessions = this.sessions.filter((session) =>
      activities.some((activity) => activity.id === session.activityId),
    );
    const meetings = this.meetings.filter(
      (meeting) => meeting.academicYearId === plan.academicYearId,
    );
    const progress = buildPlanProgress(
      plan,
      definitions,
      buildPlanContributions(activities, sessions, meetings),
    );
    return {
      year,
      plan,
      definitions,
      progress,
    };
  }

  private contributionsForPlan(planId: string) {
    const activities = this.activities.filter(
      (activity) => activity.actionPlanId === planId,
    );
    const sessions = this.sessions.filter((session) =>
      activities.some((activity) => activity.id === session.activityId),
    );
    const plan = this.plans.find((item) => item.id === planId);
    const meetings = plan
      ? this.meetings.filter(
          (meeting) => meeting.academicYearId === plan.academicYearId,
        )
      : [];
    return buildPlanContributions(activities, sessions, meetings);
  }

  hasYears(): boolean {
    return this.years.length > 0;
  }

  /** Activities for the active year, used by the Home summary cards. */
  dashboardActivities(): Activity[] {
    const plan = this.dashboardPlan();
    if (!plan) return [];
    return this.activities.filter(
      (activity) => activity.actionPlanId === plan.plan.id,
    );
  }

  dashboardSessions(): ActivitySession[] {
    const activityIds = new Set(
      this.dashboardActivities().map((activity) => activity.id),
    );
    return this.sessions.filter((session) => activityIds.has(session.activityId));
  }

  activitiesView(): ActivitiesView {
    const selectedYear = this.selectedYear;
    const selectedPlan = this.selectedPlan;
    const planActivities = selectedPlan
      ? this.activities.filter(
          (activity) => activity.actionPlanId === selectedPlan.id,
        )
      : [];
    const selectedActivityId =
      this.selectedActivityId &&
      planActivities.some((activity) => activity.id === this.selectedActivityId)
        ? this.selectedActivityId
        : null;
    const selectedActivity =
      (selectedActivityId
        ? planActivities.find((activity) => activity.id === selectedActivityId) ?? null
        : null) ??
      planActivities.find((activity) => activity.parentActivityId === null) ??
      planActivities[0] ??
      null;
    const planSessions = selectedPlan
      ? this.sessions.filter((session) =>
          planActivities.some((activity) => activity.id === session.activityId),
        )
      : [];
    return {
      years: this.years,
      plans: this.plans,
      definitions: this.selectedDefinitions,
      activities: planActivities,
      selectedYear,
      selectedPlan,
      selectedActivityId,
      selectedActivity,
      sessions: planSessions,
      expenseCategories: this.expenseCategories,
      transactions: this.transactions.filter((transaction) =>
        planActivities.some((activity) => activity.id === transaction.activityId),
      ),
      editingSessionId: this.editingSessionId,
      sessionActivityId: this.sessionActivityId,
      financeActivityId: this.financeActivityId,
      financeDirection: this.financeDirection,
      loading: this.loading,
      loadError: this.loadError,
      fieldErrors: this.fieldErrors,
      status: this.status,
      saving: this.saving,
      creatingActivity: this.creatingActivity,
      editingActivityId: this.editingActivityId,
      confirmingDeleteActivityId: this.confirmingDeleteActivityId,
      archivingActivityId: this.archivingActivityId,
      pendingDeleteSessionId: this.pendingDeleteSessionId,
    };
  }

  selectActivity(activityId: string): void {
    this.selectedActivityId = activityId;
    this.emit();
  }

  /** First activity of the selected plan (never another year's activity). */
  private firstPlanActivityId(): string | null {
    const plan = this.selectedPlan;
    const pool = plan
      ? this.activities.filter((activity) => activity.actionPlanId === plan.id)
      : this.activities;
    return pool[0]?.id ?? null;
  }

  /**
   * Start the add-session flow inside one activity. A session is a member
   * of its activity, so this always opens that activity's dedicated edit
   * page (with the add-session form scoped to it) instead of a page-level
   * session form.
   */
  beginAddSession(activityId?: string): void {
    const targetId =
      activityId ??
      this.editingActivityId ??
      this.selectedActivityId ??
      this.firstPlanActivityId();
    this.creatingActivity = false;
    this.financeActivityId = null;
    this.financeDirection = null;
    this.editingActivityId = targetId;
    this.sessionActivityId = targetId;
    this.editingSessionId = null;
    if (targetId) this.selectedActivityId = targetId;
    this.clearMessages();
    this.emit();
  }

  /** Open one recorded session inside its own activity's edit page. */
  beginEditSession(sessionId: string): void {
    const session = this.sessions.find((item) => item.id === sessionId);
    this.creatingActivity = false;
    this.financeActivityId = null;
    this.financeDirection = null;
    this.editingActivityId = session?.activityId ?? null;
    this.editingSessionId = sessionId;
    this.sessionActivityId = null;
    if (session) this.selectedActivityId = session.activityId;
    this.clearMessages();
    this.emit();
  }

  beginAddActivity(): void {
    this.creatingActivity = true;
    this.editingActivityId = null;
    this.selectedActivityId = null;
    this.editingSessionId = null;
    this.sessionActivityId = null;
    this.financeActivityId = null;
    this.financeDirection = null;
    this.clearMessages();
    this.emit();
  }

  view(): ActionPlanView {
    const selectedYear = this.selectedYear;
    const selectedPlan = this.selectedPlan;
    const selectedDefinitions = this.selectedDefinitions;
    return {
      years: this.years,
      plans: this.plans,
      definitions: this.definitions,
      selectedYear,
      selectedPlan,
      selectedDefinitions,
      progress:
        selectedPlan && selectedYear
          ? buildPlanProgress(
              selectedPlan,
              selectedDefinitions,
              this.contributionsForPlan(selectedPlan.id),
            )
          : null,
      loading: this.loading,
      loadError: this.loadError,
      fieldErrors: this.fieldErrors,
      status: this.status,
      saving: this.saving,
      creatingYear: this.creatingYear,
      editingYearId: this.editingYearId,
      reopeningYearId: this.reopeningYearId,
      confirmingArchiveId: this.confirmingArchiveId,
      editingDefinitionId: this.editingDefinitionId,
      confirmingDeleteDefinitionId: this.confirmingDeleteDefinitionId,
      addingCustom: this.addingCustom,
      importText: this.importText,
      importOpen: this.importOpen,
    };
  }

  selectYear(yearId: string): void {
    if (!this.years.some((year) => year.id === yearId)) return;
    this.selectedYearId = yearId;
    this.clearTransient();
    this.emit();
  }

  setImportText(text: string): void {
    this.importText = text;
    this.importOpen = true;
    this.fieldErrors = {};
    this.emit();
  }

  async submit(formName: string, form: HTMLFormElement): Promise<void> {
    if (this.saving) return;
    switch (formName) {
      case 'create-year':
        await this.createYear(form);
        return;
      case 'edit-year':
        await this.updateYear(form);
        return;
      case 'reopen-year':
        await this.reopenYear(form);
        return;
      case 'type-targets':
        await this.saveTypeTargets(form);
        return;
      case 'add-custom':
        await this.saveCustomDefinition(form, null);
        return;
      case 'edit-custom':
        await this.saveCustomDefinition(
          form,
          form.dataset.definitionId ?? null,
        );
        return;
      case 'import-prescribed':
        await this.importPrescribed(form);
        return;
      case 'create-activity':
        await this.createActivity(form);
        return;
      case 'edit-activity':
        await this.updateActivity(form);
        return;
      case 'save-session':
        await this.saveSession(form);
        return;
      case 'save-session-fund':
        await this.saveSessionFinance(form, 'incoming');
        return;
      case 'save-session-expense':
        await this.saveSessionFinance(form, 'outgoing');
        return;
      case 'save-activity-finance':
        await this.saveActivityFinance(form);
        return;
      default:
        return;
    }
  }

  handleAction(action: string, dataset: DOMStringMap): void {
    const yearId = dataset.yearId ?? null;
    const definitionId = dataset.definitionId ?? null;
    const activityId = dataset.activityId ?? null;

    switch (action) {
      case 'start-add-custom':
        this.addingCustom = true;
        this.editingDefinitionId = null;
        this.clearMessages();
        break;
      case 'cancel-add-custom':
        this.addingCustom = false;
        this.clearMessages();
        break;
      case 'start-edit-definition':
        this.editingDefinitionId = definitionId;
        this.addingCustom = false;
        this.clearMessages();
        break;
      case 'cancel-edit-definition':
        this.editingDefinitionId = null;
        this.clearMessages();
        break;
      case 'start-delete-definition':
        this.confirmingDeleteDefinitionId = definitionId;
        this.clearMessages();
        break;
      case 'cancel-delete-definition':
        this.confirmingDeleteDefinitionId = null;
        this.clearMessages();
        break;
      case 'confirm-delete-definition':
        if (definitionId) void this.deleteCustomDefinition(definitionId);
        return;
      case 'start-add-activity':
        this.creatingActivity = true;
        this.editingActivityId = null;
        this.selectedActivityId = null;
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.financeActivityId = null;
        this.financeDirection = null;
        this.clearMessages();
        break;
      case 'start-add-session': {
        // Sessions are added inside their activity: open that activity's edit
        // page first, then show its (scoped) add-session form.
        const targetId =
          activityId ??
          this.editingActivityId ??
          this.selectedActivityId ??
          this.firstPlanActivityId();
        this.creatingActivity = false;
        this.financeActivityId = null;
        this.financeDirection = null;
        this.editingActivityId = targetId;
        this.sessionActivityId = targetId;
        this.editingSessionId = null;
        if (targetId) this.selectedActivityId = targetId;
        this.clearMessages();
        break;
      }
      case 'cancel-add-session':
        this.sessionActivityId = null;
        this.editingSessionId = null;
        this.clearMessages();
        break;
      case 'start-edit-session': {
        const session = this.sessions.find(
          (item) => item.id === dataset.sessionId,
        );
        // Edit the session inside its own activity's dedicated edit page.
        this.creatingActivity = false;
        this.financeActivityId = null;
        this.financeDirection = null;
        this.editingActivityId = session?.activityId ?? null;
        this.editingSessionId = dataset.sessionId ?? null;
        this.sessionActivityId = null;
        if (session) this.selectedActivityId = session.activityId;
        this.clearMessages();
        break;
      }
      case 'cancel-edit-session':
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.clearMessages();
        break;
      case 'start-activity-finance':
        // Activity money is recorded inside the activity's edit page, so
        // opening it must keep that page open rather than closing back to
        // the list.
        this.creatingActivity = false;
        this.editingActivityId = activityId ?? this.editingActivityId;
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.financeActivityId = activityId;
        this.financeDirection = dataset.financeDirection === 'incoming'
          ? 'incoming'
          : 'outgoing';
        this.clearMessages();
        break;
      case 'cancel-activity-finance':
        this.financeActivityId = null;
        this.financeDirection = null;
        this.clearMessages();
        break;
      case 'cancel-add-activity':
        this.creatingActivity = false;
        this.clearMessages();
        break;
      case 'start-edit-activity':
        // Open the dedicated edit page for this one activity, generated from
        // its stored record; any session/finance editor starts closed.
        this.creatingActivity = false;
        this.editingActivityId = activityId;
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.financeActivityId = null;
        this.financeDirection = null;
        this.pendingDeleteSessionId = null;
        if (activityId) this.selectedActivityId = activityId;
        this.clearMessages();
        break;
      case 'cancel-edit-activity':
      case 'back-to-activities':
        this.editingActivityId = null;
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.financeActivityId = null;
        this.financeDirection = null;
        this.pendingDeleteSessionId = null;
        this.confirmingDeleteActivityId = null;
        this.clearMessages();
        break;
      case 'start-archive-activity':
        this.archivingActivityId = activityId;
        this.clearMessages();
        break;
      case 'cancel-archive-activity':
        this.archivingActivityId = null;
        this.clearMessages();
        break;
      case 'confirm-archive-activity':
        if (activityId) void this.archiveActivity(activityId);
        return;
      case 'start-delete-activity':
        this.confirmingDeleteActivityId = activityId;
        this.clearMessages();
        break;
      case 'cancel-delete-activity':
        this.confirmingDeleteActivityId = null;
        this.clearMessages();
        break;
      case 'confirm-delete-activity':
        if (activityId) void this.deleteActivity(activityId);
        return;
      case 'start-delete-session':
        this.pendingDeleteSessionId = dataset.sessionId ?? null;
        this.clearMessages();
        break;
      case 'cancel-delete-session':
        this.pendingDeleteSessionId = null;
        this.clearMessages();
        break;
      case 'confirm-delete-session':
        if (this.pendingDeleteSessionId) {
          if (this.pendingDeleteSessionId === this.editingSessionId) {
            this.editingSessionId = null;
            this.sessionActivityId = null;
          }
          void this.deleteSession(this.pendingDeleteSessionId);
        }
        this.pendingDeleteSessionId = null;
        return;
      case 'start-edit-year':
        this.editingYearId = yearId;
        this.clearMessages();
        break;
      case 'cancel-edit-year':
        this.editingYearId = null;
        this.clearMessages();
        break;
      case 'start-archive-year':
        this.confirmingArchiveId = yearId;
        this.clearMessages();
        break;
      case 'cancel-archive-year':
        this.confirmingArchiveId = null;
        this.clearMessages();
        break;
      case 'confirm-archive-year':
        if (yearId) void this.archiveYear(yearId);
        return;
      case 'start-reopen-year':
        this.reopeningYearId = yearId;
        this.clearMessages();
        break;
      case 'cancel-reopen-year':
        this.reopeningYearId = null;
        this.clearMessages();
        break;
      default:
        return;
    }
    this.emit();
  }

  private get selectedYear(): AcademicYear | null {
    return (
      this.years.find((year) => year.id === this.selectedYearId) ?? null
    );
  }

  private get selectedPlan(): ActionPlan | null {
    const year = this.selectedYear;
    if (!year) return null;
    return (
      this.plans.find((plan) => plan.academicYearId === year.id) ?? null
    );
  }

  private get selectedDefinitions(): ActivityDefinition[] {
    const plan = this.selectedPlan;
    if (!plan) return [];
    return this.definitions.filter(
      (definition) => definition.actionPlanId === plan.id,
    );
  }

  private async refreshData(preferredYearId?: string): Promise<void> {
    const [
      years,
      plans,
      definitions,
      activities,
      sessions,
      meetings,
      expenseCategories,
      transactions,
    ] = await Promise.all([
      this.repository.listAcademicYears(),
      this.repository.listActionPlans(),
      this.repository.listDefinitions(),
      this.activityRepository.listActivities(),
      this.activityRepository.listSessions(),
      this.attendanceRepository.listMeetings(),
      this.financeRepository.listExpenseCategories(),
      this.financeRepository.listTransactions(),
    ]);
    this.years = years;
    this.plans = plans;
    this.definitions = definitions;
    this.activities = activities;
    this.sessions = sessions;
    this.meetings = meetings;
    this.expenseCategories = expenseCategories;
    this.transactions = transactions;

    const preferred =
      preferredYearId ??
      (this.selectedYearId &&
      years.some((year) => year.id === this.selectedYearId)
        ? this.selectedYearId
        : null);
    const active = years.find((year) => year.status === 'active');
    this.selectedYearId =
      preferred ?? active?.id ?? years[0]?.id ?? null;
  }

  private async createYear(form: HTMLFormElement): Promise<void> {
    const parsed = academicYearInputSchema.safeParse({
      label: readFormField(form, 'label'),
      startDate: readFormField(form, 'startDate'),
      endDate: readFormField(form, 'endDate'),
      copyFromYearId: readFormField(form, 'copyFromYearId') || null,
    });
    if (!parsed.success) {
      this.creatingYear = true;
      this.fieldErrors = fieldErrorsFrom(parsed.error.issues);
      this.status = {
        tone: 'error',
        message: 'Check the highlighted year fields and try again.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.creatingYear = true;
    this.emit();
    try {
      const created = await this.repository.createAcademicYear({
        ...parsed.data,
        copyFromYearId: parsed.data.copyFromYearId ?? null,
      });
      this.creatingYear = false;
      this.fieldErrors = {};
      await this.refreshData(created.year.id);
      this.status = {
        tone: 'success',
        message: `Created academic year ${created.year.label}.`,
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async updateYear(form: HTMLFormElement): Promise<void> {
    const yearId = form.dataset.yearId ?? '';
    const parsed = academicYearInputSchema.safeParse({
      label: readFormField(form, 'label'),
      startDate: readFormField(form, 'startDate'),
      endDate: readFormField(form, 'endDate'),
      copyFromYearId: null,
    });
    if (!parsed.success) {
      this.fieldErrors = fieldErrorsFrom(parsed.error.issues);
      this.status = {
        tone: 'error',
        message: 'Check the highlighted year fields and try again.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      await this.repository.updateAcademicYear(yearId, {
        ...parsed.data,
        copyFromYearId: null,
      });
      this.editingYearId = null;
      this.fieldErrors = {};
      await this.refreshData(yearId);
      this.status = {
        tone: 'success',
        message: 'Academic year details saved.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async archiveYear(yearId: string): Promise<void> {
    this.beginSave();
    this.emit();
    try {
      await this.repository.archiveAcademicYear(yearId);
      this.confirmingArchiveId = null;
      await this.refreshData(yearId);
      this.status = {
        tone: 'success',
        message:
          'Academic year archived. It is now read-only history until reopened for correction.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async reopenYear(form: HTMLFormElement): Promise<void> {
    const yearId = form.dataset.yearId ?? '';
    const reason = readFormField(form, 'reason').trim();
    if (!reason || reason.length > 300) {
      this.fieldErrors = {
        reason: 'Enter a correction reason of 300 characters or fewer.',
      };
      this.status = {
        tone: 'error',
        message: 'A correction reason is required to reopen an archived year.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      await this.repository.reopenAcademicYear(yearId, reason);
      this.reopeningYearId = null;
      await this.refreshData(yearId);
      this.status = {
        tone: 'success',
        message:
          'Year reopened for correction. The previously active year is now archived.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveTypeTargets(form: HTMLFormElement): Promise<void> {
    const targets = emptyTypeTargets();
    const fieldErrors: Record<string, string> = {};

    for (const type of ACTIVITY_TYPES) {
      const value = readFormField(form, type).trim();
      if (!value) {
        targets[type] = 0;
        continue;
      }
      const minutes = parseHoursInput(value);
      if (minutes === null) {
        fieldErrors[type] =
          'Enter a non-negative decimal number of hours with up to two decimals.';
      } else {
        targets[type] = minutes;
      }
    }

    const parsed = typeTargetsSchema.safeParse(targets);
    if (Object.keys(fieldErrors).length > 0 || !parsed.success) {
      this.fieldErrors = fieldErrors;
      this.status = {
        tone: 'error',
        message: 'Check the highlighted target fields and try again.',
      };
      this.emit();
      return;
    }

    const plan = this.selectedPlan;
    if (!plan) {
      this.status = {
        tone: 'error',
        message: 'Select a year with an action plan before saving targets.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      await this.repository.updateTypeTargets(plan.id, parsed.data);
      this.fieldErrors = {};
      await this.refreshData(plan.academicYearId);
      this.status = { tone: 'success', message: 'Plan targets saved.' };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private readCustomDefinition(
    form: HTMLFormElement,
  ): CustomDefinitionInput | null {
    const fields = customDefinitionFieldsSchema.safeParse({
      name: readFormField(form, 'name'),
      activityType: readFormField(form, 'activityType'),
      description: readFormField(form, 'description'),
    });
    const fieldErrors: Record<string, string> = {};
    if (!fields.success) {
      Object.assign(fieldErrors, fieldErrorsFrom(fields.error.issues));
    }

    const targetText = readFormField(form, 'targetHours').trim();
    let targetMinutes: number | null = null;
    if (targetText) {
      targetMinutes = parseHoursInput(targetText);
      if (targetMinutes === null) {
        fieldErrors.targetHours =
          'Enter a non-negative decimal number of hours with up to two decimals, or leave blank.';
      }
    }

    if (!fields.success || Object.keys(fieldErrors).length > 0) {
      this.fieldErrors = fieldErrors;
      this.status = {
        tone: 'error',
        message: 'Check the highlighted custom activity fields and try again.',
      };
      this.emit();
      return null;
    }

    return { ...fields.data, targetMinutes };
  }

  private async saveCustomDefinition(
    form: HTMLFormElement,
    definitionId: string | null,
  ): Promise<void> {
    const plan = this.selectedPlan;
    if (!plan) {
      this.status = {
        tone: 'error',
        message: 'Select a year with an action plan first.',
      };
      this.emit();
      return;
    }
    const input = this.readCustomDefinition(form);
    if (!input) return;

    this.beginSave();
    this.emit();
    try {
      if (definitionId) {
        await this.repository.updateCustomDefinition(definitionId, input);
      } else {
        await this.repository.addCustomDefinition(plan.id, input);
      }
      this.editingDefinitionId = null;
      this.addingCustom = false;
      this.fieldErrors = {};
      await this.refreshData(plan.academicYearId);
      this.status = {
        tone: 'success',
        message: definitionId
          ? 'Custom activity saved.'
          : 'Custom activity added.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async deleteCustomDefinition(definitionId: string): Promise<void> {
    this.beginSave();
    this.emit();
    try {
      await this.repository.deleteCustomDefinition(definitionId);
      this.confirmingDeleteDefinitionId = null;
      await this.refreshData();
      this.status = {
        tone: 'success',
        message: 'Custom activity deleted.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async createActivity(form: HTMLFormElement): Promise<void> {
    const plan = this.selectedPlan;
    if (!plan) {
      this.status = {
        tone: 'error',
        message: 'Select a year with an action plan before recording activities.',
      };
      this.emit();
      return;
    }

    const parentActivityId =
      readFormField(form, 'parentActivityId').trim() || null;
    const definitionId =
      readFormField(form, 'definitionId').trim() || null;

    const fields = customDefinitionFieldsSchema.safeParse({
      name: readFormField(form, 'name'),
      activityType: readFormField(form, 'activityType'),
      description: readFormField(form, 'description'),
    });
    const fieldErrors: Record<string, string> = {};
    if (!fields.success) {
      Object.assign(fieldErrors, fieldErrorsFrom(fields.error.issues));
    }

    let targetMinutes: number | null = null;
    const targetText = readFormField(form, 'targetHours').trim();
    if (targetText) {
      targetMinutes = parseHoursInput(targetText);
      if (targetMinutes === null) {
        fieldErrors.targetHours =
          'Enter a non-negative decimal number of hours with up to two decimals, or leave blank.';
      }
    }

    let source: DefinitionSource = 'custom';
    let prescribedKey: string | null = null;
    let resolvedDefinitionId = definitionId;
    if (definitionId) {
      const definition = this.selectedDefinitions.find(
        (item) => item.id === definitionId,
      );
      if (definition) {
        source = definition.source;
        prescribedKey = definition.prescribedKey;
        resolvedDefinitionId = definition.id;
        targetMinutes = definition.targetMinutes;
      }
    }

    if (!fields.success || Object.keys(fieldErrors).length > 0) {
      this.fieldErrors = fieldErrors;
      this.status = {
        tone: 'error',
        message: 'Check the highlighted activity fields and try again.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      const created = await this.activityRepository.createActivity({
        actionPlanId: plan.id,
        parentActivityId,
        definitionId: resolvedDefinitionId,
        source,
        prescribedKey,
        activityType: fields.data.activityType,
        name: fields.data.name,
        description: fields.data.description,
        targetMinutes,
      });
      this.creatingActivity = false;
      this.selectedActivityId = created.id;
      // The new activity opens on its dedicated edit page, where its first
      // session can be added inside it.
      this.editingActivityId = created.id;
      this.sessionActivityId = created.id;
      this.editingSessionId = null;
      this.financeActivityId = null;
      this.financeDirection = null;
      await this.refreshData(plan.academicYearId);
      this.status = {
        tone: 'success',
        message: 'Activity recorded. Add its first session.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async updateActivity(form: HTMLFormElement): Promise<void> {
    const activityId = form.dataset.activityId ?? '';
    const existing = this.activities.find(
      (activity) => activity.id === activityId,
    );
    const plan = this.selectedPlan;
    if (!existing || !plan) {
      this.status = {
        tone: 'error',
        message: 'Select an activity before saving it.',
      };
      this.emit();
      return;
    }

    // The flat editor has no parent picker; keep a legacy subactivity's parent
    // instead of silently promoting it when the form is saved.
    const parentActivityId =
      readFormField(form, 'parentActivityId').trim() || existing.parentActivityId;
    const definitionId =
      readFormField(form, 'definitionId').trim() || null;

    const fields = customDefinitionFieldsSchema.safeParse({
      name: readFormField(form, 'name'),
      activityType: readFormField(form, 'activityType'),
      description: readFormField(form, 'description'),
    });
    const fieldErrors: Record<string, string> = {};
    if (!fields.success) {
      Object.assign(fieldErrors, fieldErrorsFrom(fields.error.issues));
    }

    let targetMinutes: number | null = null;
    const targetText = readFormField(form, 'targetHours').trim();
    if (targetText) {
      targetMinutes = parseHoursInput(targetText);
      if (targetMinutes === null) {
        fieldErrors.targetHours =
          'Enter a non-negative decimal number of hours with up to two decimals, or leave blank.';
      }
    }

    let source: DefinitionSource = existing.source;
    let prescribedKey: string | null = existing.prescribedKey;
    let resolvedDefinitionId = definitionId;
    if (definitionId) {
      const definition = this.selectedDefinitions.find(
        (item) => item.id === definitionId,
      );
      if (definition) {
        source = definition.source;
        prescribedKey = definition.prescribedKey;
        resolvedDefinitionId = definition.id;
        targetMinutes = definition.targetMinutes;
      }
    }

    if (!fields.success || Object.keys(fieldErrors).length > 0) {
      this.fieldErrors = fieldErrors;
      this.status = {
        tone: 'error',
        message: 'Check the highlighted activity fields and try again.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      const updated = await this.activityRepository.updateActivity(activityId, {
        actionPlanId: plan.id,
        parentActivityId,
        definitionId: resolvedDefinitionId,
        source,
        prescribedKey,
        activityType: fields.data.activityType,
        name: fields.data.name,
        description: fields.data.description,
        targetMinutes,
      });
      // Stay on this activity's edit page so its sessions remain in view.
      this.editingActivityId = updated.id;
      this.editingSessionId = null;
      this.sessionActivityId = null;
      this.financeActivityId = null;
      this.financeDirection = null;
      this.fieldErrors = {};
      await this.refreshData(plan.academicYearId);
      this.status = { tone: 'success', message: 'Activity saved.' };
      if (updated.id) this.selectedActivityId = updated.id;
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveSession(form: HTMLFormElement): Promise<void> {
    const activityId =
      readFormField(form, 'activityId') ||
      form.dataset.activityId ||
      this.editingActivityId ||
      this.selectedActivityId ||
      '';
    const sessionId = form.dataset.sessionId ?? null;
    const activity = this.activities.find((item) => item.id === activityId) ?? null;
    if (!activity) {
      this.status = {
        tone: 'error',
        message: 'Select an activity before recording a session.',
      };
      this.emit();
      return;
    }

    const date = readFormField(form, 'sessionDate');
    const hoursText = readFormField(form, 'sessionHours').trim();
    const description = readFormField(form, 'sessionDescription');
    const minutes = hoursText ? parseHoursInput(hoursText) : null;
    if (!date || minutes === null) {
      this.fieldErrors = {
        sessionDate: 'Pick a session date.',
        sessionHours: 'Enter a session duration in hours.',
      };
      this.status = {
        tone: 'error',
        message: 'Check the highlighted session fields and try again.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      if (sessionId) {
        await this.activityRepository.updateSession(sessionId, {
          date,
          minutes,
          description,
        });
      } else {
        await this.activityRepository.createSession({
          activityId: activity.id,
          date,
          minutes,
          description,
        });
      }
      // Stay inside the owning activity's edit page after saving its session.
      this.editingActivityId = activity.id;
      this.selectedActivityId = activity.id;
      this.editingSessionId = null;
      this.sessionActivityId = null;
      await this.refreshData(activity.actionPlanId
        ? this.selectedYear?.id
        : undefined);
      this.status = { tone: 'success', message: 'Session saved.' };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  /**
   * Session finance. A session can have one incoming fund-raised entry and any
   * number of outgoing expenses; the repository enforces both rules.
   */
  private async saveSessionFinance(
    form: HTMLFormElement,
    direction: 'incoming' | 'outgoing',
  ): Promise<void> {
    const sessionId = form.dataset.sessionId ?? this.editingSessionId ?? '';
    const session = this.sessions.find((item) => item.id === sessionId);
    const activity = session
      ? this.activities.find((item) => item.id === session.activityId)
      : undefined;
    const year = this.selectedYear;
    const plan = this.selectedPlan;
    if (!session || !activity || !year || !plan) {
      this.status = {
        tone: 'error',
        message: 'Choose a saved session before adding its finance.',
      };
      this.emit();
      return;
    }

    const amountText = readFormField(form, 'financeAmount').trim();
    const amountPaise = amountText ? parseRupeesToPaise(amountText) : null;
    if (amountPaise === null) {
      this.fieldErrors = {
        financeAmount: 'Enter an amount greater than zero in rupees.',
      };
      this.status = {
        tone: 'error',
        message: 'Enter a valid rupee amount.',
      };
      this.emit();
      return;
    }

    const expenseCategoryId = readFormField(form, 'expenseCategoryId') || null;
    if (direction === 'outgoing' && expenseCategoryId === null) {
      this.fieldErrors = {
        expenseCategoryId: 'Choose an expense category.',
      };
      this.status = {
        tone: 'error',
        message: 'Choose an expense category for this expense.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      await this.financeRepository.postTransaction({
        academicYearId: year.id,
        direction,
        amountPaise,
        transactionDate: session.date,
        fundingCategory:
          activity.fundingCategory ?? ('general' as FundingCategory),
        expenseCategoryId: direction === 'outgoing' ? expenseCategoryId : null,
        activityId: activity.id,
        sessionId: session.id,
        description:
          readFormField(form, 'financeDescription').trim() ||
          (direction === 'incoming' ? 'Fund raised' : 'Session expense'),
        referenceNumber: '',
        counterparty: '',
        paymentMode: '',
        notes: '',
      });
      this.fieldErrors = {};
      await this.refreshData(year.id);
      this.status = {
        tone: 'success',
        message:
          direction === 'incoming'
            ? 'Fund raised recorded for this session.'
            : 'Expense recorded for this session.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveActivityFinance(form: HTMLFormElement): Promise<void> {
    const activityId = form.dataset.activityId ?? this.financeActivityId ?? '';
    const directionField = readFormField(form, 'direction');
    const direction =
      directionField === 'incoming'
        ? 'incoming'
        : directionField === 'outgoing'
          ? 'outgoing'
          : form.dataset.financeDirection === 'incoming'
            ? 'incoming'
            : 'outgoing';
    const activity = this.activities.find((item) => item.id === activityId);
    const year = this.selectedYear;
    if (!activity || !year) {
      this.status = {
        tone: 'error',
        message: 'Choose an activity before adding finance.',
      };
      this.emit();
      return;
    }

    const amountText = readFormField(form, 'financeAmount').trim();
    const amountPaise = amountText ? parseRupeesToPaise(amountText) : null;
    if (amountPaise === null) {
      this.fieldErrors = { financeAmount: 'Enter an amount greater than zero.' };
      this.status = { tone: 'error', message: 'Enter a valid rupee amount.' };
      this.emit();
      return;
    }
    const expenseCategoryId = readFormField(form, 'expenseCategoryId') || null;
    if (direction === 'outgoing' && expenseCategoryId === null) {
      this.fieldErrors = { expenseCategoryId: 'Choose an expense category.' };
      this.status = { tone: 'error', message: 'Choose an expense category.' };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      await this.financeRepository.postTransaction({
        academicYearId: year.id,
        direction,
        amountPaise,
        transactionDate: readFormField(form, 'financeDate') || year.startDate,
        fundingCategory:
          activity.fundingCategory ?? ('general' as FundingCategory),
        expenseCategoryId: direction === 'outgoing' ? expenseCategoryId : null,
        activityId: activity.id,
        sessionId: null,
        description:
          readFormField(form, 'financeDescription').trim() ||
          (direction === 'incoming' ? 'Activity income' : 'Activity expense'),
        referenceNumber: '',
        counterparty: '',
        paymentMode: '',
        notes: '',
      });
      this.financeActivityId = null;
      this.financeDirection = null;
      this.fieldErrors = {};
      await this.refreshData(year.id);
      this.status = {
        tone: 'success',
        message:
          direction === 'incoming'
            ? 'Activity income recorded.'
            : 'Activity expense recorded.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async archiveActivity(activityId: string): Promise<void> {
    this.beginSave();
    this.emit();
    try {
      await this.activityRepository.archiveActivity(activityId);
      this.archivingActivityId = null;
      if (this.editingActivityId === activityId) {
        this.editingActivityId = null;
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.financeActivityId = null;
        this.financeDirection = null;
      }
      await this.refreshData();
      this.status = {
        tone: 'success',
        message: 'Activity archived. It no longer contributes to plan hours.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async deleteActivity(activityId: string): Promise<void> {
    this.beginSave();
    this.emit();
    try {
      await this.activityRepository.deleteActivity(activityId);
      this.confirmingDeleteActivityId = null;
      this.selectedActivityId = null;
      if (this.editingActivityId === activityId) {
        this.editingActivityId = null;
        this.editingSessionId = null;
        this.sessionActivityId = null;
        this.financeActivityId = null;
        this.financeDirection = null;
      }
      await this.refreshData();
      this.status = {
        tone: 'success',
        message: 'Activity and its linked sessions were deleted.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async importPrescribed(form: HTMLFormElement): Promise<void> {
    const plan = this.selectedPlan;
    if (!plan) {
      this.status = {
        tone: 'error',
        message: 'Select a year with an action plan first.',
      };
      this.emit();
      return;
    }

    const text = readFormField(form, 'prescribedJson').trim();
    this.importOpen = true;
    if (!text) {
      this.fieldErrors = {
        import: 'Paste JSON or choose a JSON file first.',
      };
      this.status = {
        tone: 'error',
        message: 'No prescribed-definition JSON was supplied.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      const result = await this.repository.importPrescribedDefinitions(
        plan.id,
        text,
      );
      this.importText = '';
      this.fieldErrors = {};
      await this.refreshData(plan.academicYearId);
      this.status = {
        tone: 'success',
        message:
          result.skipped > 0
            ? `Imported ${result.inserted} prescribed ${result.inserted === 1 ? 'definition' : 'definitions'}; skipped ${result.skipped} existing ${result.skipped === 1 ? 'key' : 'keys'}. Existing prescribed records were not changed.`
            : `Imported ${result.inserted} prescribed ${result.inserted === 1 ? 'definition' : 'definitions'}.`,
      };
    } catch (error) {
      this.status = {
        tone: 'error',
        message: errorMessage(error),
      };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private beginSave(): void {
    this.saving = true;
    this.fieldErrors = {};
    this.status = null;
  }

  private clearMessages(): void {
    this.fieldErrors = {};
    this.status = null;
  }

  private clearTransient(): void {
    this.clearMessages();
    this.creatingYear = false;
    this.editingYearId = null;
    this.reopeningYearId = null;
    this.confirmingArchiveId = null;
    this.editingDefinitionId = null;
    this.confirmingDeleteDefinitionId = null;
    this.addingCustom = false;
    this.importOpen = false;
    this.creatingActivity = false;
    this.editingActivityId = null;
    this.confirmingDeleteActivityId = null;
    this.archivingActivityId = null;
    this.selectedActivityId = null;
    this.pendingDeleteSessionId = null;
    this.editingSessionId = null;
    this.sessionActivityId = null;
    this.financeActivityId = null;
    this.financeDirection = null;
  }

  private async deleteSession(sessionId: string): Promise<void> {
    const session = this.sessions.find((item) => item.id === sessionId) ?? null;
    const activityId = session?.activityId ?? this.selectedActivityId ?? '';
    const activity = this.activities.find((item) => item.id === activityId) ?? null;
    if (!activity) {
      this.status = {
        tone: 'error',
        message: 'Select an activity before deleting a session.',
      };
      this.emit();
      return;
    }
    this.beginSave();
    this.emit();
    try {
      await this.activityRepository.deleteSession(sessionId);
      this.sessions = await this.activityRepository.listSessions();
      this.status = { tone: 'success', message: 'Session deleted.' };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
