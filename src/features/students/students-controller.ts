import {
  ActionPlanRepositoryError,
  type ActionPlanRepository,
} from '../../data/action-plan-repository';
import {
  StudentRepositoryError,
  type StudentRepository,
} from '../../data/student-repository';
import {
  StudentImportFileError,
  readStudentImportFile,
  studentImportTemplateCsv,
} from '../../data/student-import-reader';
import {
  enrollmentInputSchema,
  studentInputSchema,
} from '../../data/schemas';
import type { AcademicYear } from '../../domain/action-plan';
import {
  compareStudents,
  type EnrollmentInput,
  type Student,
  type StudentEnrollment,
  type StudentInput,
} from '../../domain/student';
import {
  autoMapStudentImport,
  emptyStudentImportMapping,
  isStudentImportMappingValid,
  previewStudentImport,
  STUDENT_IMPORT_FIELDS,
  type StudentImportField,
  type StudentImportMapping,
  type StudentImportPreview,
} from '../../domain/student-import';
import { downloadTextFile } from '../../shared/download';
import { readFormField } from '../../shared/form';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import type {
  StudentRegisterRow,
  StudentsView,
} from './students-page';

interface StudentsControllerCallbacks {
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
  if (error instanceof StudentRepositoryError) return error.message;
  if (error instanceof ActionPlanRepositoryError) return error.message;
  if (error instanceof StudentImportFileError) return error.message;
  return 'The change was not saved. IndexedDB may be unavailable or out of space, so nothing was changed.';
}

function nullableDate(value: string): string | null {
  const trimmed = value.trim();
  return trimmed || null;
}

/**
 * Owns the Students screen: identity, year-specific enrolments, batch
 * completion and the preview/commit student import. The shell delegates forms,
 * clicks and file changes here.
 */
export class StudentsController {
  private years: AcademicYear[] = [];
  private students: Student[] = [];
  private enrollments: StudentEnrollment[] = [];
  private selectedYearId: string | null = null;

  private loading = false;
  private loadError: string | null = null;
  private saving = false;
  private fieldErrors: Record<string, string> = {};
  private status: PlanStatusMessage | null = null;

  private creatingStudent = false;
  private editingStudentId: string | null = null;
  private editingEnrollmentId: string | null = null;
  private enrollingStudentId: string | null = null;
  private completingBatchLabel: string | null = null;

  private importOpen = false;
  private importFileName = '';
  private importRows: string[][] | null = null;
  private importMapping: StudentImportMapping = emptyStudentImportMapping();
  private importPreview: StudentImportPreview | null = null;
  private importError: string | null = null;
  private importDefaults = { batchLabel: '', grade: '', stream: '' };

  constructor(
    private readonly planRepository: ActionPlanRepository,
    private readonly repository: StudentRepository,
    private readonly callbacks: StudentsControllerCallbacks,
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

  /** Number of students enrolled in the active academic year. */
  activeStudentCount(): number {
    const year = this.years.find((item) => item.status === 'active');
    if (!year) return this.students.length;
    return this.enrollments.filter(
      (enrollment) => enrollment.academicYearId === year.id,
    ).length;
  }

  view(): StudentsView {
    const selectedYear = this.selectedYear;
    const yearEnrollments = selectedYear
      ? this.enrollments.filter(
          (enrollment) => enrollment.academicYearId === selectedYear.id,
        )
      : [];
    const byStudent = new Map(
      yearEnrollments.map((enrollment) => [enrollment.studentId, enrollment]),
    );
    const rows: StudentRegisterRow[] = this.students
      .slice()
      .sort(compareStudents)
      .map((student) => ({
        student,
        enrollment: byStudent.get(student.id) ?? null,
      }));

    return {
      years: this.years,
      selectedYear,
      rows,
      enrollments: yearEnrollments,
      loading: this.loading,
      loadError: this.loadError,
      saving: this.saving,
      fieldErrors: this.fieldErrors,
      status: this.status,
      creatingStudent: this.creatingStudent,
      editingStudentId: this.editingStudentId,
      editingEnrollmentId: this.editingEnrollmentId,
      enrollingStudentId: this.enrollingStudentId,
      completingBatchLabel: this.completingBatchLabel,
      importOpen: this.importOpen,
      importFileName: this.importFileName,
      importHeaders: this.importRows?.[0] ?? [],
      importMapping: this.importMapping,
      importPreview: this.importPreview,
      importError: this.importError,
      importDefaults: this.importDefaults,
    };
  }

  selectYear(yearId: string): void {
    if (!this.years.some((year) => year.id === yearId)) return;
    this.selectedYearId = yearId;
    this.clearTransient();
    this.emit();
  }

  handleAction(action: string, dataset: DOMStringMap): void {
    const studentId = dataset.studentId ?? null;
    const enrollmentId = dataset.enrollmentId ?? null;
    const batchLabel = dataset.batchLabel ?? null;

    switch (action) {
      case 'start-add-student':
        this.creatingStudent = true;
        this.editingStudentId = null;
        this.editingEnrollmentId = null;
        this.clearMessages();
        break;
      case 'cancel-add-student':
        this.creatingStudent = false;
        this.clearMessages();
        break;
      case 'start-edit-student':
        this.editingStudentId = studentId;
        this.creatingStudent = false;
        this.clearMessages();
        break;
      case 'cancel-edit-student':
        this.editingStudentId = null;
        this.clearMessages();
        break;
      case 'start-edit-enrollment':
        this.editingEnrollmentId = enrollmentId;
        this.enrollingStudentId = null;
        this.clearMessages();
        break;
      case 'cancel-edit-enrollment':
        this.editingEnrollmentId = null;
        this.clearMessages();
        break;
      case 'start-enroll-student':
        this.enrollingStudentId = studentId;
        this.editingEnrollmentId = null;
        this.clearMessages();
        break;
      case 'cancel-enroll-student':
        this.enrollingStudentId = null;
        this.clearMessages();
        break;
      case 'start-complete-batch':
        this.completingBatchLabel = batchLabel;
        this.clearMessages();
        break;
      case 'cancel-complete-batch':
        this.completingBatchLabel = null;
        this.clearMessages();
        break;
      case 'confirm-complete-batch':
        if (batchLabel) void this.completeBatch(batchLabel);
        return;
      case 'open-import':
        this.importOpen = true;
        this.clearMessages();
        break;
      case 'close-import':
        this.resetImport();
        this.clearMessages();
        break;
      case 'download-template':
        downloadTextFile('students-template.csv', studentImportTemplateCsv());
        this.status = {
          tone: 'info',
          message:
            'CSV template downloaded. Fill it in, or map your own Excel columns.',
        };
        break;
      case 'preview-import':
        this.showFieldErrors({
          import: 'Choose a student spreadsheet first, then map the columns.',
        });
        break;
      case 'cancel-import-preview':
        this.importPreview = null;
        this.importError = null;
        this.clearMessages();
        break;
      case 'commit-import':
        void this.commitImport();
        return;
      default:
        return;
    }
    this.emit();
  }

  async submit(formName: string, form: HTMLFormElement): Promise<void> {
    if (this.saving) return;
    switch (formName) {
      case 'add-student':
        await this.addStudent(form);
        return;
      case 'edit-student':
        await this.updateStudent(form);
        return;
      case 'edit-enrollment':
        await this.updateEnrollment(form);
        return;
      case 'add-enrollment':
        await this.addEnrollment(form);
        return;
      case 'import-preview':
        await this.previewImport(form);
        return;
      default:
        return;
    }
  }

  async acceptImportFile(file: File): Promise<void> {
    this.importPreview = null;
    this.importError = null;
    this.importFileName = file.name;
    this.fieldErrors = {};
    try {
      const rows = await readStudentImportFile(file);
      this.importRows = rows;
      this.importMapping = autoMapStudentImport(rows[0] ?? []);
      this.status = {
        tone: 'info',
        message:
          'File read on this device. Map the columns, preview the rows, then commit.',
      };
    } catch (error) {
      this.importRows = null;
      this.importMapping = emptyStudentImportMapping();
      this.importError = errorMessage(error);
      this.status = { tone: 'error', message: this.importError };
    }
    this.emit();
  }

  setImportMapping(fieldName: string, index: number | null): void {
    if (!(STUDENT_IMPORT_FIELDS as readonly string[]).includes(fieldName)) {
      return;
    }
    this.importMapping = {
      ...this.importMapping,
      [fieldName as StudentImportField]: index,
    };
    this.importPreview = null;
    this.importError = null;
    this.emit();
  }

  private get selectedYear(): AcademicYear | null {
    return (
      this.years.find((year) => year.id === this.selectedYearId) ?? null
    );
  }

  private async refresh(preferredYearId?: string): Promise<void> {
    const [years, students, enrollments] = await Promise.all([
      this.planRepository.listAcademicYears(),
      this.repository.listStudents(),
      this.repository.listEnrollments(),
    ]);
    this.years = years;
    this.students = students;
    this.enrollments = enrollments;

    const preferred =
      preferredYearId &&
      years.some((year) => year.id === preferredYearId)
        ? preferredYearId
        : null;
    const current =
      this.selectedYearId &&
      years.some((year) => year.id === this.selectedYearId)
        ? this.selectedYearId
        : null;
    const active = years.find((year) => year.status === 'active');
    this.selectedYearId = preferred ?? current ?? active?.id ?? years[0]?.id ?? null;
  }

  private readStudentInput(form: HTMLFormElement): StudentInput | null {
    const parsed = studentInputSchema.safeParse({
      enrollmentNumber: readFormField(form, 'enrollmentNumber'),
      applicationNumber: readFormField(form, 'applicationNumber'),
      name: readFormField(form, 'name'),
      phone: readFormField(form, 'phone'),
      dateOfBirth: nullableDate(readFormField(form, 'dateOfBirth')),
      gender: readFormField(form, 'gender'),
      bloodType: readFormField(form, 'bloodType'),
      nssEnrollmentDate: nullableDate(
        readFormField(form, 'nssEnrollmentDate'),
      ),
    });
    if (!parsed.success) {
      this.showFieldErrors(fieldErrorsFrom(parsed.error.issues));
      return null;
    }
    return parsed.data;
  }

  private readEnrollmentInput(
    form: HTMLFormElement,
    academicYearId: string,
  ): EnrollmentInput | null {
    const parsed = enrollmentInputSchema.safeParse({
      academicYearId,
      batchLabel: readFormField(form, 'batchLabel'),
      grade: readFormField(form, 'grade'),
      stream: readFormField(form, 'stream'),
      status: readFormField(form, 'enrollmentStatus') || 'active',
      startDate: nullableDate(readFormField(form, 'startDate')),
      endDate: nullableDate(readFormField(form, 'endDate')),
    });
    if (!parsed.success) {
      this.showFieldErrors(fieldErrorsFrom(parsed.error.issues));
      return null;
    }
    return parsed.data;
  }

  private showFieldErrors(errors: Record<string, string>): void {
    this.fieldErrors = errors;
    this.status = {
      tone: 'error',
      message: 'Check the highlighted student fields and try again.',
    };
    this.emit();
  }

  private async addStudent(form: HTMLFormElement): Promise<void> {
    const year = this.selectedYear;
    if (!year) {
      this.status = {
        tone: 'error',
        message: 'Create an academic year before adding students.',
      };
      this.emit();
      return;
    }
    if (year.status !== 'active') {
      this.status = {
        tone: 'error',
        message: 'Archived years are read-only. Reopen the year for correction first.',
      };
      this.emit();
      return;
    }
    const student = this.readStudentInput(form);
    if (!student) return;
    const enrollment = this.readEnrollmentInput(form, year.id);
    if (!enrollment) return;

    this.beginSave();
    this.emit();
    try {
      await this.repository.createStudentWithEnrollment(student, enrollment);
      this.creatingStudent = false;
      this.fieldErrors = {};
      await this.refresh(year.id);
      this.status = {
        tone: 'success',
        message: `Added ${student.name} to ${year.label}.`,
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async updateStudent(form: HTMLFormElement): Promise<void> {
    const studentId = form.dataset.studentId ?? '';
    const student = this.readStudentInput(form);
    if (!student) return;

    this.beginSave();
    this.emit();
    try {
      await this.repository.updateStudent(studentId, student);
      this.editingStudentId = null;
      this.fieldErrors = {};
      await this.refresh();
      this.status = { tone: 'success', message: 'Student details saved.' };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async addEnrollment(form: HTMLFormElement): Promise<void> {
    const year = this.selectedYear;
    const studentId = form.dataset.studentId ?? '';
    if (!year) {
      this.status = {
        tone: 'error',
        message: 'Choose an academic year first.',
      };
      this.emit();
      return;
    }
    const enrollment = this.readEnrollmentInput(form, year.id);
    if (!enrollment) return;

    this.beginSave();
    this.emit();
    try {
      await this.repository.createEnrollment(studentId, enrollment);
      this.enrollingStudentId = null;
      this.fieldErrors = {};
      await this.refresh(year.id);
      this.status = {
        tone: 'success',
        message: `Student enrolled in ${year.label}.`,
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async updateEnrollment(form: HTMLFormElement): Promise<void> {
    const year = this.selectedYear;
    const enrollmentId = form.dataset.enrollmentId ?? '';
    if (!year) {
      this.status = {
        tone: 'error',
        message: 'Choose an academic year first.',
      };
      this.emit();
      return;
    }
    const enrollment = this.readEnrollmentInput(form, year.id);
    if (!enrollment) return;

    this.beginSave();
    this.emit();
    try {
      await this.repository.updateEnrollment(enrollmentId, enrollment);
      this.editingEnrollmentId = null;
      this.fieldErrors = {};
      await this.refresh(year.id);
      this.status = {
        tone: 'success',
        message: 'Year-specific enrolment saved.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async completeBatch(batchLabel: string): Promise<void> {
    const year = this.selectedYear;
    if (!year) return;
    this.beginSave();
    this.emit();
    try {
      const count = await this.repository.completeBatch(
        year.id,
        batchLabel,
        year.endDate,
      );
      this.completingBatchLabel = null;
      await this.refresh(year.id);
      this.status = {
        tone: 'success',
        message: `Completed ${count} ${count === 1 ? 'enrolment' : 'enrolments'} in ${batchLabel}. Student identities and all history were preserved.`,
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async previewImport(form: HTMLFormElement): Promise<void> {
    const year = this.selectedYear;
    if (!year) {
      this.showFieldErrors({ import: 'Choose an academic year first.' });
      return;
    }
    if (year.status !== 'active') {
      this.showFieldErrors({
        import: 'Archived years are read-only. Reopen the year for correction first.',
      });
      return;
    }
    if (!this.importRows || this.importRows.length === 0) {
      this.showFieldErrors({
        import: 'Choose an .xlsx workbook or .csv file first.',
      });
      return;
    }
    if (!isStudentImportMappingValid(this.importMapping)) {
      this.showFieldErrors({
        import: 'Map both the enrollment number and student name columns.',
      });
      return;
    }

    this.importDefaults = {
      batchLabel: readFormField(form, 'importBatchLabel').trim(),
      grade: readFormField(form, 'importGrade').trim(),
      stream: readFormField(form, 'importStream').trim(),
    };

    this.importPreview = previewStudentImport({
      rows: this.importRows,
      mapping: this.importMapping,
      context: {
        academicYearId: year.id,
        defaultBatchLabel: this.importDefaults.batchLabel,
        defaultGrade: this.importDefaults.grade,
        defaultStream: this.importDefaults.stream,
        existingStudents: this.students.map((student) => ({
          normalizedEnrollmentNumber: student.normalizedEnrollmentNumber,
          name: student.name,
        })),
      },
    });
    this.importError = null;
    this.fieldErrors = {};
    this.status = null;
    this.emit();
  }

  private async commitImport(): Promise<void> {
    const year = this.selectedYear;
    const preview = this.importPreview;
    if (!year || !preview) return;
    const ready = preview.rows.filter(
      (row) => row.status === 'ready' && row.student && row.enrollment,
    );
    if (ready.length === 0) {
      this.status = {
        tone: 'error',
        message: 'No rows are ready to import. Nothing was committed.',
      };
      this.emit();
      return;
    }

    this.beginSave();
    this.emit();
    try {
      const result = await this.repository.importStudents(
        year.id,
        ready.map((row) => ({
          rowNumber: row.rowNumber,
          student: row.student!,
          enrollment: row.enrollment!,
        })),
      );
      await this.refresh(year.id);
      const messages = [
        `Import finished: ${result.inserted} inserted, ${result.skipped} skipped, ${result.errored} errored.`,
      ];
      if (preview.skipped > 0) {
        messages.push(
          `${preview.skipped} ${preview.skipped === 1 ? 'row was' : 'rows were'} skipped before commit.`,
        );
      }
      this.status = {
        tone: result.errored > 0 ? 'error' : 'success',
        message: messages.join(' '),
      };
      this.resetImport();
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private resetImport(): void {
    this.importOpen = false;
    this.importFileName = '';
    this.importRows = null;
    this.importMapping = emptyStudentImportMapping();
    this.importPreview = null;
    this.importError = null;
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
    this.creatingStudent = false;
    this.editingStudentId = null;
    this.editingEnrollmentId = null;
    this.enrollingStudentId = null;
    this.completingBatchLabel = null;
    this.resetImport();
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
