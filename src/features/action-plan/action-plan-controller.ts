import {
  ActionPlanRepositoryError,
  type ActionPlanRepository,
} from '../../data/action-plan-repository';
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
} from '../../domain/action-plan';
import {
  buildPlanProgress,
  type PlanProgress,
} from '../../domain/plan-progress';
import { parseHoursInput } from '../../shared/duration';
import { readFormField } from '../../shared/form';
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
  private selectedYearId: string | null = null;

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

  constructor(
    private readonly repository: ActionPlanRepository,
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
    return {
      year,
      plan,
      definitions,
      progress: buildPlanProgress(plan, definitions),
    };
  }

  hasYears(): boolean {
    return this.years.length > 0;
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
          ? buildPlanProgress(selectedPlan, selectedDefinitions)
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
      default:
        return;
    }
  }

  handleAction(action: string, dataset: DOMStringMap): void {
    const yearId = dataset.yearId ?? null;
    const definitionId = dataset.definitionId ?? null;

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
    const [years, plans, definitions] = await Promise.all([
      this.repository.listAcademicYears(),
      this.repository.listActionPlans(),
      this.repository.listDefinitions(),
    ]);
    this.years = years;
    this.plans = plans;
    this.definitions = definitions;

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
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
