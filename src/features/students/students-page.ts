import type { AcademicYear } from '../../domain/action-plan';
import {
  STUDENT_ENROLLMENT_STATUSES,
  STUDENT_ENROLLMENT_STATUS_LABELS,
  type Student,
  type StudentEnrollment,
} from '../../domain/student';
import {
  STUDENT_IMPORT_FIELDS,
  STUDENT_IMPORT_FIELD_LABELS,
  STUDENT_IMPORT_REQUIRED_FIELDS,
  type StudentImportMapping,
  type StudentImportPreview,
} from '../../domain/student-import';
import { formatDateOnly } from '../../shared/date';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import { exportControls } from '../exports/export-controls';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';

export interface StudentRegisterRow {
  student: Student;
  enrollment: StudentEnrollment | null;
}

export interface StudentsView {
  years: readonly AcademicYear[];
  selectedYear: AcademicYear | null;
  rows: readonly StudentRegisterRow[];
  enrollments: readonly StudentEnrollment[];
  loading: boolean;
  loadError: string | null;
  saving: boolean;
  fieldErrors: Record<string, string>;
  status: PlanStatusMessage | null;
  creatingStudent: boolean;
  editingStudentId: string | null;
  editingEnrollmentId: string | null;
  enrollingStudentId: string | null;
  completingBatchLabel: string | null;
  importOpen: boolean;
  importFileName: string;
  importHeaders: readonly string[];
  importMapping: StudentImportMapping;
  importPreview: StudentImportPreview | null;
  importError: string | null;
  importDefaults: { batchLabel: string; grade: string; stream: string };
}

function statusCallout(status: PlanStatusMessage | null): string {
  if (!status) return '';
  const role = status.tone === 'error' ? 'alert' : 'status';
  return `
    <div class="callout callout--${status.tone}" role="${role}" data-students-status>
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

function field(
  name: string,
  label: string,
  value: string,
  options: {
    maxLength?: number;
    supportingText?: string;
    error?: string;
    type?: 'text' | 'date' | 'tel';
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
      ${options.required ? 'required' : ''}
      ${supporting}
      ${error}
    ></md-outlined-text-field>
  `;
}

function enrollmentStatusSelect(
  value: StudentEnrollment['status'],
  error?: string,
): string {
  return `
    <label class="field-label" for="enrollment-status">Enrolment status</label>
    <select class="select-field" id="enrollment-status" name="enrollmentStatus">
      ${STUDENT_ENROLLMENT_STATUSES.map(
        (status) =>
          `<option value="${status}" ${value === status ? 'selected' : ''}>${STUDENT_ENROLLMENT_STATUS_LABELS[status]}</option>`,
      ).join('')}
    </select>
    ${error ? `<p class="field-error" role="alert">${escapeHtml(error)}</p>` : ''}
  `;
}

function studentFields(
  view: StudentsView,
  student: Student | null,
  prefix: string,
): string {
  return `
    ${field('enrollmentNumber', 'Enrollment number', student?.enrollmentNumber ?? '', {
      maxLength: 60,
      required: true,
      error: view.fieldErrors.enrollmentNumber,
      supportingText: 'Unique after trimming and ignoring letter case.',
    })}
    ${field('name', 'Student name', student?.name ?? '', {
      maxLength: 160,
      required: true,
      error: view.fieldErrors.name,
    })}
    ${field('applicationNumber', 'Application number (optional)', student?.applicationNumber ?? '', {
      maxLength: 60,
      error: view.fieldErrors.applicationNumber,
    })}
    ${field('phone', 'Phone (optional)', student?.phone ?? '', {
      maxLength: 30,
      type: 'tel',
      error: view.fieldErrors.phone,
      supportingText: 'Never logged or sent off this device.',
    })}
    ${field('dateOfBirth', 'School date of birth (optional)', student?.dateOfBirth ?? '', {
      type: 'date',
      error: view.fieldErrors.dateOfBirth,
    })}
    ${field('gender', 'Gender (optional)', student?.gender ?? '', {
      maxLength: 40,
      error: view.fieldErrors.gender,
    })}
    ${field('bloodType', 'Blood type (optional)', student?.bloodType ?? '', {
      maxLength: 20,
      error: view.fieldErrors.bloodType,
    })}
    ${field('nssEnrollmentDate', 'NSS enrollment date (optional)', student?.nssEnrollmentDate ?? '', {
      type: 'date',
      error: view.fieldErrors.nssEnrollmentDate,
    })}
    <p class="form-help">
      Identity fields stay with the student. Grade, stream, batch and status are
      stored per academic year (${escapeHtml(prefix)}).
    </p>
  `;
}

function enrollmentFields(
  view: StudentsView,
  enrollment: StudentEnrollment | null,
  defaultYear: AcademicYear | null,
): string {
  return `
    ${field('batchLabel', 'Batch label', enrollment?.batchLabel ?? '', {
      maxLength: 60,
      required: true,
      error: view.fieldErrors.batchLabel,
      supportingText: 'For example Plus One or Plus Two. Two consecutive batches may be active.',
    })}
    ${field('grade', 'Grade / class (optional)', enrollment?.grade ?? '', {
      maxLength: 40,
      error: view.fieldErrors.grade,
    })}
    ${field('stream', 'Stream (optional)', enrollment?.stream ?? '', {
      maxLength: 80,
      error: view.fieldErrors.stream,
    })}
    ${enrollmentStatusSelect(enrollment?.status ?? 'active', view.fieldErrors.status)}
    ${field('startDate', 'Enrolment start (optional)', enrollment?.startDate ?? defaultYear?.startDate ?? '', {
      type: 'date',
      error: view.fieldErrors.startDate,
    })}
    ${field('endDate', 'Enrolment end (optional)', enrollment?.endDate ?? '', {
      type: 'date',
      error: view.fieldErrors.endDate,
    })}
  `;
}

function addStudentForm(view: StudentsView): string {
  if (!view.selectedYear || view.selectedYear.status !== 'active') return '';
  return `
    <form class="stack-form" data-students-form="add-student" data-testid="add-student-form" novalidate>
      <h3 class="form-title">Add a student to ${escapeHtml(view.selectedYear.label)}</h3>
      ${studentFields(view, null, view.selectedYear.label)}
      <h4 class="form-subtitle">Enrolment for this year</h4>
      ${enrollmentFields(view, null, view.selectedYear)}
      <div class="form-actions">
        <md-filled-button type="submit" data-testid="save-student" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Add student'}
        </md-filled-button>
        <md-text-button type="button" data-students-action="cancel-add-student">Cancel</md-text-button>
      </div>
    </form>
  `;
}

function editStudentForm(view: StudentsView, student: Student): string {
  return `
    <form class="stack-form" data-students-form="edit-student" data-student-id="${student.id}" novalidate>
      <h3 class="form-title">Edit student details</h3>
      ${studentFields(view, student, 'enrolment is edited separately')}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save details'}
        </md-filled-button>
        <md-text-button type="button" data-students-action="cancel-edit-student">Cancel</md-text-button>
      </div>
    </form>
  `;
}

function enrollmentForm(
  view: StudentsView,
  enrollment: StudentEnrollment | null,
  studentId: string,
): string {
  const editing = enrollment !== null;
  return `
    <form
      class="stack-form"
      data-students-form="${editing ? 'edit-enrollment' : 'add-enrollment'}"
      data-student-id="${studentId}"
      ${editing ? `data-enrollment-id="${enrollment.id}"` : ''}
      novalidate
    >
      <h3 class="form-title">${editing ? 'Edit year-specific enrolment' : 'Enrol in this academic year'}</h3>
      ${enrollmentFields(view, enrollment, view.selectedYear)}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save enrolment'}
        </md-filled-button>
        <md-text-button
          type="button"
          data-students-action="${editing ? 'cancel-edit-enrollment' : 'cancel-enroll-student'}"
        >Cancel</md-text-button>
      </div>
    </form>
  `;
}

function studentCard(view: StudentsView, row: StudentRegisterRow): string {
  const { student, enrollment } = row;
  const archived = view.selectedYear?.status !== 'active';
  const editable = !archived;
  const details: [string, string][] = [
    ['Enrollment no.', student.enrollmentNumber],
    ['Application no.', student.applicationNumber],
    ['Phone', student.phone],
    [
      'Date of birth',
      student.dateOfBirth ? formatDateOnly(student.dateOfBirth) : '',
    ],
    ['Gender', student.gender],
    ['Blood type', student.bloodType],
    [
      'NSS enrollment date',
      student.nssEnrollmentDate
        ? formatDateOnly(student.nssEnrollmentDate)
        : '',
    ],
  ];
  const visibleDetails = details.filter(([, value]) => value.trim() !== '');

  return `
    <article class="definition-card student-card" data-testid="student-card" data-student-id="${student.id}">
      <div class="definition-card__head">
        <span class="badge ${enrollment?.status === 'active' ? 'badge--active' : 'badge--muted'}">
          ${enrollment ? STUDENT_ENROLLMENT_STATUS_LABELS[enrollment.status] : 'Not enrolled'}
        </span>
        ${enrollment?.batchLabel ? `<span class="badge badge--custom">${escapeHtml(enrollment.batchLabel)}</span>` : ''}
      </div>
      <h3 class="definition-card__title">${escapeHtml(student.name)}</h3>
      <p class="definition-card__type">
        ${
          enrollment
            ? [
                enrollment.grade ? `Grade ${escapeHtml(enrollment.grade)}` : '',
                enrollment.stream ? `Stream ${escapeHtml(enrollment.stream)}` : '',
                enrollment.batchLabel ? escapeHtml(enrollment.batchLabel) : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : 'No enrolment for this academic year'
        }
      </p>
      <dl class="detail-list">
        ${visibleDetails
          .map(
            ([label, value]) => `
          <div class="detail-list__row">
            <dt>${label}</dt>
            <dd>${escapeHtml(value)}</dd>
          </div>`,
          )
          .join('')}
      </dl>
      ${
        enrollment && (enrollment.startDate || enrollment.endDate)
          ? `<p class="definition-card__support">${
              enrollment.startDate ? `Starts ${formatDateOnly(enrollment.startDate)}` : ''
            }${enrollment.startDate && enrollment.endDate ? ' · ' : ''}${
              enrollment.endDate ? `Ends ${formatDateOnly(enrollment.endDate)}` : ''
            }</p>`
          : ''
      }
      <div class="definition-card__actions">
        <md-text-button data-students-action="start-edit-student" data-student-id="${student.id}">
          Edit details
        </md-text-button>
        ${
          editable
            ? enrollment
              ? `<md-text-button data-students-action="start-edit-enrollment" data-student-id="${student.id}" data-enrollment-id="${enrollment.id}">
                  Edit year enrolment
                </md-text-button>`
              : `<md-text-button data-students-action="start-enroll-student" data-student-id="${student.id}">
                  Enrol in this year
                </md-text-button>`
            : ''
        }
      </div>
      ${view.editingStudentId === student.id ? editStudentForm(view, student) : ''}
      ${
        editable &&
        (view.editingEnrollmentId === enrollment?.id ||
          (view.enrollingStudentId === student.id && !enrollment))
          ? enrollmentForm(view, enrollment, student.id)
          : ''
      }
    </article>
  `;
}

function batchSummary(view: StudentsView): string {
  const batches = new Map<
    string,
    { active: number; completed: number; inactive: number }
  >();
  for (const enrollment of view.enrollments) {
    const counts = batches.get(enrollment.batchLabel) ?? {
      active: 0,
      completed: 0,
      inactive: 0,
    };
    counts[enrollment.status] += 1;
    batches.set(enrollment.batchLabel, counts);
  }
  if (batches.size === 0) return '';

  return `
    <section class="section" aria-labelledby="students-batches-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="students-batches-heading">Batches this year</h2>
          <span class="section__meta">Two consecutive batches can be active at once</span>
        </div>
      </div>
      <div class="batch-list">
        ${[...batches.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([label, counts]) => `
            <div class="batch-card" data-testid="batch-card">
              <div>
                <p class="batch-card__title">${escapeHtml(label)}</p>
                <p class="batch-card__meta">
                  ${counts.active} active · ${counts.completed} completed${
                    counts.inactive > 0 ? ` · ${counts.inactive} inactive` : ''
                  }
                </p>
              </div>
              ${
                counts.active > 0 && view.selectedYear?.status === 'active'
                  ? `<md-text-button
                      data-students-action="start-complete-batch"
                      data-batch-label="${escapeHtml(label)}"
                    >Complete batch</md-text-button>`
                  : `<span class="badge badge--muted">${counts.active > 0 ? 'Read-only year' : 'Batch closed'}</span>`
              }
              ${
                view.completingBatchLabel === label
                  ? `<div class="confirm-card" role="alert">
                      <p class="confirm-card__text">
                        Complete every active enrolment in ${escapeHtml(label)} for
                        ${escapeHtml(view.selectedYear?.label ?? 'this year')}? Student
                        identities, attendance and all history are preserved.
                      </p>
                      <div class="confirm-card__actions">
                        <md-filled-button
                          data-students-action="confirm-complete-batch"
                          data-batch-label="${escapeHtml(label)}"
                          ${view.saving ? 'disabled' : ''}
                        >Complete batch</md-filled-button>
                        <md-text-button data-students-action="cancel-complete-batch">Cancel</md-text-button>
                      </div>
                    </div>`
                  : ''
              }
            </div>`)
          .join('')}
      </div>
    </section>
  `;
}

function mappingSelect(
  fieldName: (typeof STUDENT_IMPORT_FIELDS)[number],
  view: StudentsView,
): string {
  const required = (
    STUDENT_IMPORT_REQUIRED_FIELDS as readonly string[]
  ).includes(fieldName);
  return `
    <div class="mapping-row">
      <label class="field-label" for="mapping-${fieldName}">
        ${STUDENT_IMPORT_FIELD_LABELS[fieldName]}${required ? ' *' : ''}
      </label>
      <select
        class="select-field"
        id="mapping-${fieldName}"
        data-import-mapping="${fieldName}"
      >
        <option value="">Not mapped</option>
        ${view.importHeaders
          .map(
            (header, index) =>
              `<option value="${index}" ${
                view.importMapping[fieldName] === index ? 'selected' : ''
              }>${escapeHtml(header || `Column ${index + 1}`)}</option>`,
          )
          .join('')}
      </select>
    </div>
  `;
}

function importPreviewTable(preview: StudentImportPreview): string {
  return `
    <div class="import-summary" data-testid="import-summary">
      <span class="badge badge--active">${preview.ready} ready</span>
      <span class="badge badge--muted">${preview.skipped} skipped</span>
      <span class="badge ${preview.errored > 0 ? 'badge--error' : 'badge--muted'}">${preview.errored} errored</span>
      <span class="section__meta">${preview.total} data rows</span>
    </div>
    <div class="table-scroll">
      <table class="data-table" data-testid="import-preview-table">
        <thead>
          <tr><th scope="col">Row</th><th scope="col">Enrollment</th><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Result</th></tr>
        </thead>
        <tbody>
          ${preview.rows
            .map(
              (row) => `
            <tr class="import-row import-row--${row.status}">
              <td>${row.rowNumber}</td>
              <td>${escapeHtml(row.enrollmentNumber)}</td>
              <td>${escapeHtml(row.name)}</td>
              <td>${row.status === 'ready' ? 'Ready' : row.status === 'skipped' ? 'Skipped' : 'Error'}</td>
              <td>${escapeHtml(row.message)}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function importSection(view: StudentsView): string {
  if (view.selectedYear?.status !== 'active') return '';
  const preview = view.importPreview;
  return `
    <details class="disclosure" ${view.importOpen || view.importFileName ? 'open' : ''}>
      <summary class="disclosure__summary">Import students from Excel or CSV</summary>
      <div class="disclosure__body">
        <p class="form-help">
          Upload an .xlsx or .csv list, map its columns, preview every row, then
          confirm. Nothing is written until you commit, and an existing student is
          never overwritten. Use the CSV template if you do not have a file.
        </p>
        <div class="form-actions">
          <md-outlined-button data-students-action="download-template" data-testid="download-student-template">
            ${icon('download', { slot: 'icon' })}
            Download CSV template
          </md-outlined-button>
          <md-text-button data-students-action="close-import">Close import</md-text-button>
        </div>
        <label class="field-label" for="student-import-file">Student spreadsheet</label>
        <input
          class="file-field"
          id="student-import-file"
          name="studentFile"
          type="file"
          accept=".xlsx,.xlsm,.csv,text/csv"
          data-testid="student-import-file"
        />
        ${
          view.importFileName
            ? `<p class="form-help" data-testid="import-file-name">Selected: ${escapeHtml(view.importFileName)}${view.importHeaders.length > 0 ? ` · ${view.importHeaders.length} columns` : ''}</p>`
            : ''
        }
        ${
          view.importError
            ? `<div class="callout callout--error" role="alert"><span class="callout__icon">${icon('error')}</span><p class="callout__body">${escapeHtml(view.importError)}</p></div>`
            : ''
        }
        ${
          view.importHeaders.length > 0
            ? `<form class="stack-form" id="student-import-form" data-students-form="import-preview" novalidate>
                <h3 class="form-title">Column mapping and defaults</h3>
                <p class="form-help">
                  Map the required enrollment number and student name columns.
                  Optional columns use the defaults below only when no column is mapped.
                </p>
                <div class="mapping-grid">
                  ${STUDENT_IMPORT_FIELDS.map((fieldName) => mappingSelect(fieldName, view)).join('')}
                </div>
                ${field('importBatchLabel', 'Default batch label', view.importDefaults.batchLabel, {
                  maxLength: 60,
                  supportingText: 'Used when no batch column is mapped. Required if the file has no batch column.',
                  error: view.fieldErrors.import,
                })}
                ${field('importGrade', 'Default grade / class (optional)', view.importDefaults.grade, {
                  maxLength: 40,
                })}
                ${field('importStream', 'Default stream (optional)', view.importDefaults.stream, {
                  maxLength: 80,
                })}
                <div class="form-actions">
                  <md-filled-button type="submit" data-testid="preview-student-import" ${view.saving ? 'disabled' : ''}>
                    ${icon('checkCircle', { slot: 'icon' })}
                    Preview import
                  </md-filled-button>
                </div>
              </form>`
            : ''
        }
        ${
          preview
            ? `<section class="import-preview" aria-labelledby="import-preview-heading">
                <h3 class="form-title" id="import-preview-heading">Preview before commit</h3>
                ${importPreviewTable(preview)}
                <div class="form-actions">
                  <md-filled-button
                    data-students-action="commit-import"
                    data-testid="commit-student-import"
                    ${view.saving || preview.ready === 0 ? 'disabled' : ''}
                  >
                    ${icon('save', { slot: 'icon' })}
                    ${view.saving ? 'Committing…' : `Commit ${preview.ready} ${preview.ready === 1 ? 'student' : 'students'}`}
                  </md-filled-button>
                  <md-text-button data-students-action="cancel-import-preview">Cancel preview</md-text-button>
                </div>
                <p class="form-help">
                  Skipped and errored rows write nothing. Commit adds only the ready
                  rows and reports inserted, skipped and errored counts.
                </p>
              </section>`
            : ''
        }
      </div>
    </details>
  `;
}

export function renderStudents(view: StudentsView): string {
  const register = view.rows.length
    ? view.rows.map((row) => studentCard(view, row)).join('')
    : `<div class="empty-inline" data-testid="students-empty">
        No students recorded yet. Add one manually or import a spreadsheet.
        Nothing is pre-filled with fake students.
      </div>`;

  return `
    <div class="page page--students" data-testid="students-page">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">Students</h1>
          <p class="page-heading__support">
            Stable identities and year-specific enrolments for two consecutive batches.
          </p>
        </div>
        <span class="badge">${view.rows.length} ${view.rows.length === 1 ? 'student' : 'students'}</span>
      </header>

      ${
        view.selectedYear
          ? exportControls({
              target: 'student-register',
              testId: 'student-register-export',
              help: 'The register omits phone numbers and dates of birth.',
            })
          : ''
      }

      ${statusCallout(view.status)}
      ${
        view.loadError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Student data could not be read</p>
                <p class="callout__body">${escapeHtml(view.loadError)}</p>
              </div>
            </div>`
          : ''
      }
      ${
        view.loading
          ? `<p class="form-help" role="status">Loading students from this device…</p>`
          : ''
      }

      <section class="section" aria-labelledby="students-year-heading">
        <div class="section__header">
          <h2 class="section__title" id="students-year-heading">Academic year</h2>
          <span class="section__meta">Grade and stream belong to the enrolment</span>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">No academic year exists yet. Create one from the action plan first.</div>`
            : `<div class="select-row">
                <label class="field-label" for="students-year-select">View year</label>
                <select class="select-field" id="students-year-select" data-testid="students-year-select">
                  ${view.years
                    .map(
                      (year) =>
                        `<option value="${year.id}" ${view.selectedYear?.id === year.id ? 'selected' : ''}>${escapeHtml(year.label)} · ${year.status === 'archived' ? 'archived' : 'active'}</option>`,
                    )
                    .join('')}
                </select>
              </div>
              ${
                view.selectedYear?.status !== 'active'
                  ? `<div class="callout callout--info" role="status">
                      <span class="callout__icon">${icon('lock')}</span>
                      <p class="callout__body">
                        This year is archived. Student records remain readable and
                        history is preserved; enrolments are read-only until the year
                        is reopened for correction.
                      </p>
                    </div>`
                  : ''
              }`
        }
      </section>

      ${batchSummary(view)}

      <section class="section" aria-labelledby="students-register-heading">
        <div class="section__header">
          <div>
            <h2 class="section__title" id="students-register-heading">Student register</h2>
            <span class="section__meta">${view.rows.length} ${view.rows.length === 1 ? 'student' : 'students'} · ${view.enrollments.length} enrolled this year</span>
          </div>
          ${
            view.selectedYear?.status === 'active'
              ? `<md-outlined-button data-students-action="start-add-student" data-testid="start-add-student">
                  ${icon('add', { slot: 'icon' })}
                  Add student
                </md-outlined-button>`
              : ''
          }
        </div>
        ${
          view.selectedYear?.status === 'active' && view.creatingStudent
            ? addStudentForm(view)
            : ''
        }
        ${register}
      </section>

      ${importSection(view)}

      <footer class="page-footer">
        ${icon('lock')} Two batches can be active at once. Completing a batch preserves
        every student, attendance record and report.
      </footer>
    </div>
  `;
}
