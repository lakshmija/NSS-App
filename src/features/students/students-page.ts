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
import { formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import type { StudentDetailReport } from '../../domain/student-hours';
import {
  REPORT_LANGUAGE_LABELS,
  reportText,
  type ReportLanguage,
} from '../../shared/report-language';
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
  /** Student whose attendance-and-hours report is open, if any. */
  reportStudentId: string | null;
  studentReport: StudentDetailReport | null;
  reportLanguage: ReportLanguage;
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
): string {
  return `
    ${field('enrollmentNumber', 'Enrollment number', student?.enrollmentNumber ?? '', {
      maxLength: 60,
      required: true,
      error: view.fieldErrors.enrollmentNumber,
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
      ${studentFields(view, null)}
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

/** The single Edit form for a student: identity plus this year's enrolment. */
function editStudentForm(view: StudentsView, row: StudentRegisterRow): string {
  const { student, enrollment } = row;
  return `
    <form
      class="stack-form"
      data-students-form="edit-student"
      data-student-id="${student.id}"
      ${enrollment ? `data-enrollment-id="${enrollment.id}"` : ''}
      novalidate
    >
      <h3 class="form-title">Edit student</h3>
      ${studentFields(view, student)}
      <h4 class="form-subtitle">Enrolment for this year</h4>
      ${enrollmentFields(view, enrollment, view.selectedYear)}
      <div class="form-actions">
        <md-filled-button type="submit" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : 'Save'}
        </md-filled-button>
        <md-text-button type="button" data-students-action="cancel-edit-student">Cancel</md-text-button>
      </div>
    </form>
  `;
}

function studentReportStatus(
  status: 'present' | 'absent' | 'unmarked',
  language: ReportLanguage,
): string {
  return status === 'present'
    ? reportText('present', language)
    : status === 'absent'
      ? reportText('absent', language)
      : reportText('unmarked', language);
}

/** One student's attendance and hours for the selected year, opened from the card. */
function studentReportPanel(view: StudentsView): string {
  const report = view.studentReport;
  if (!report) return '';
  const lang = view.reportLanguage;
  const languageOptions = (Object.keys(REPORT_LANGUAGE_LABELS) as ReportLanguage[])
    .map(
      (language) =>
        `<option value="${language}" ${lang === language ? 'selected' : ''}>${escapeHtml(REPORT_LANGUAGE_LABELS[language])}</option>`,
    )
    .join('');
  return `
    <section class="section" aria-label="${escapeHtml(reportText('studentReport', lang))}" data-testid="student-report-panel">
      <div class="section__header">
        <h4 class="section__title">${escapeHtml(reportText('studentReport', lang))} — ${escapeHtml(report.student.name)}</h4>
        <md-text-button data-students-action="close-student-report">${escapeHtml(reportText('closeReport', lang))}</md-text-button>
      </div>
      <div class="select-row">
        <label class="field-label" for="student-report-language-${report.student.id}">${escapeHtml(reportText('language', lang))}</label>
        <select class="select-field" id="student-report-language-${report.student.id}" data-testid="student-report-language" data-student-report-language>
          ${languageOptions}
        </select>
      </div>
      <div class="attendance-counts">
        <span class="badge badge--active">${escapeHtml(reportText('activityHours', lang))}: ${formatMinutesAsHours(report.totals.activityMinutes)}</span>
        <span class="badge badge--muted">${escapeHtml(reportText('activityPA', lang))}: ${report.totals.activityPresentCount} / ${report.totals.activityAbsentCount}</span>
        <span class="badge badge--active">${escapeHtml(reportText('meetingHours', lang))}: ${formatMinutesAsHours(report.totals.meetingMinutes)}</span>
        <span class="badge badge--muted">${escapeHtml(reportText('meetingPA', lang))}: ${report.totals.meetingPresentCount} / ${report.totals.meetingAbsentCount}</span>
      </div>
      <div class="form-actions export-actions">
        <md-outlined-button type="button" data-export="student-report" data-export-format="xlsx" data-student-id="${report.student.id}" data-testid="student-report-export-excel">
          ${icon('download', { slot: 'icon' })}
          ${escapeHtml(reportText('exportExcel', lang))}
        </md-outlined-button>
        <md-outlined-button type="button" data-export="student-report" data-export-format="pdf" data-student-id="${report.student.id}">
          ${escapeHtml(reportText('exportPdf', lang))}
        </md-outlined-button>
      </div>
      ${
        report.sessions.length === 0
          ? `<div class="empty-inline">${escapeHtml(reportText('noSessions', lang))}</div>`
          : `<div class="table-scroll">
              <table class="data-table" data-testid="student-report-sessions">
                <thead>
                  <tr>
                    <th scope="col">${escapeHtml(reportText('date', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('activity', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('session', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('description', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('hours', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('status', lang))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${report.sessions
                    .map(
                      (row) => `
                      <tr data-testid="student-report-session-row" data-session-id="${row.session.id}">
                        <td>${formatDateOnly(row.session.date)}</td>
                        <td>${escapeHtml(row.activity.name)}</td>
                        <td>${escapeHtml(row.session.description)}</td>
                        <td>${escapeHtml(row.activity.description)}</td>
                        <td>${formatMinutesAsHours(row.creditedMinutes)}</td>
                        <td>${escapeHtml(studentReportStatus(row.status, lang))}</td>
                      </tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
      ${
        report.meetings.length === 0
          ? ''
          : `<div class="table-scroll">
              <table class="data-table" data-testid="student-report-meetings">
                <thead>
                  <tr>
                    <th scope="col">${escapeHtml(reportText('date', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('meeting', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('description', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('hours', lang))}</th>
                    <th scope="col">${escapeHtml(reportText('status', lang))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${report.meetings
                    .map(
                      (row) => `
                      <tr data-testid="student-report-meeting-row" data-meeting-id="${row.meeting.id}">
                        <td>${formatDateOnly(row.meeting.date)}</td>
                        <td>${escapeHtml(row.meeting.title)}</td>
                        <td>${escapeHtml(row.meeting.description)}</td>
                        <td>${formatMinutesAsHours(row.creditedMinutes)}</td>
                        <td>${escapeHtml(studentReportStatus(row.status, lang))}</td>
                      </tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    </section>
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
        <md-text-button data-students-action="view-student-report" data-student-id="${student.id}">
          ${escapeHtml(reportText('viewReport', view.reportLanguage))}
        </md-text-button>
        ${
          editable
            ? `<md-text-button data-students-action="start-edit-student" data-student-id="${student.id}">
                Edit
              </md-text-button>`
            : ''
        }
      </div>
      ${view.editingStudentId === student.id ? editStudentForm(view, row) : ''}
      ${view.reportStudentId === student.id ? studentReportPanel(view) : ''}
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
        <h2 class="section__title" id="students-batches-heading">Batches this year</h2>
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
                <div class="mapping-grid">
                  ${STUDENT_IMPORT_FIELDS.map((fieldName) => mappingSelect(fieldName, view)).join('')}
                </div>
                ${field('importBatchLabel', 'Default batch label', view.importDefaults.batchLabel, {
                  maxLength: 60,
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
        No students recorded yet.
      </div>`;

  return `
    <div class="page page--students" data-testid="students-page">
      <header class="page-heading">
        <h1 class="page-heading__title">Students</h1>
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
                      <p class="callout__body">This year is archived.</p>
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
    </div>
  `;
}
