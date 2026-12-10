import {
  ACTIVITY_TYPE_LABELS,
  type AcademicYear,
  type ActionPlan,
  type ActivityType,
} from '../../domain/action-plan';
import type { Activity } from '../../domain/activity';
import type {
  MeetingAttendanceReport,
  ReportFilters,
  RosterEntry,
  SessionAttendanceReport,
  StudentHoursReport,
} from '../../domain/student-hours';
import type { Student, StudentEnrollment } from '../../domain/student';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import {
  exportControls,
  reportExportOptions,
} from '../exports/export-controls';

export type ReportsTab = 'students' | 'sessions' | 'meetings';

export type ReportSection =
  | 'progress'
  | 'sessions'
  | 'students'
  | 'sessionAttendance'
  | 'meetings'
  | 'funds'
  | 'expenses';

export const REPORT_SECTION_LABELS: Record<ReportSection, string> = {
  progress: 'Action plan progress',
  sessions: 'All sessions with activity and hours',
  students: 'Student-wise hours and attendance',
  sessionAttendance: 'Attendance per session',
  meetings: 'Regular meetings',
  funds: 'Funds raised',
  expenses: 'Expenses',
};

export const DEFAULT_REPORT_SECTIONS: readonly ReportSection[] = [
  'progress',
  'sessions',
  'students',
  'sessionAttendance',
  'funds',
  'expenses',
];

export interface ReportsView {
  years: readonly AcademicYear[];
  selectedYear: AcademicYear | null;
  plan: ActionPlan | null;
  filters: ReportFilters;
  filterErrors: Record<string, string>;
  appliedFilters: readonly { key: string; label: string; value: string }[];
  mainActivities: readonly Activity[];
  roster: readonly RosterEntry[];
  streams: readonly string[];
  tab: ReportsTab;
  sections: readonly ReportSection[];
  studentReport: StudentHoursReport;
  sessionReport: SessionAttendanceReport;
  meetingReport: MeetingAttendanceReport;
  loading: boolean;
  loadError: string | null;
}

function selectField(options: {
  id: string;
  filter: string;
  label: string;
  value: string;
  choices: readonly { value: string; label: string }[];
  emptyLabel: string;
  error?: string;
}): string {
  const choices = options.choices
    .map(
      (choice) =>
        `<option value="${escapeHtml(choice.value)}" ${options.value === choice.value ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`,
    )
    .join('');
  return `
    <div class="select-row">
      <label class="field-label" for="${options.id}">${escapeHtml(options.label)}</label>
      <select
        class="select-field"
        id="${options.id}"
        data-reports-filter="${options.filter}"
        aria-describedby="${options.id}-error"
      >
        <option value="">${escapeHtml(options.emptyLabel)}</option>
        ${choices}
      </select>
      ${
        options.error
          ? `<p class="field-error" id="${options.id}-error">${escapeHtml(options.error)}</p>`
          : `<p class="field-error" id="${options.id}-error" hidden></p>`
      }
    </div>
  `;
}

function dateField(options: {
  id: string;
  filter: string;
  label: string;
  value: string | null;
  error?: string;
}): string {
  return `
    <div class="select-row">
      <label class="field-label" for="${options.id}">${escapeHtml(options.label)}</label>
      <input
        class="select-field"
        type="date"
        id="${options.id}"
        data-reports-filter="${options.filter}"
        value="${escapeHtml(options.value ?? '')}"
        aria-describedby="${options.id}-error"
      />
      ${
        options.error
          ? `<p class="field-error" id="${options.id}-error">${escapeHtml(options.error)}</p>`
          : `<p class="field-error" id="${options.id}-error" hidden></p>`
      }
    </div>
  `;
}

function appliedFilters(view: ReportsView): string {
  if (view.appliedFilters.length === 0) {
    return `<p class="form-help" data-testid="applied-filters">No report filters are applied.</p>`;
  }
  return `
    <div class="attendance-counts" data-testid="applied-filters">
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

function countBadges(counts: { present: number; absent: number; unmarked: number }): string {
  return `
    <div class="attendance-counts">
      <span class="badge badge--active">${counts.present} present</span>
      <span class="badge badge--muted">${counts.absent} absent</span>
      <span class="badge badge--muted">${counts.unmarked} unmarked</span>
    </div>
  `;
}

function studentReportTab(view: ReportsView): string {
  const report = view.studentReport;
  if (report.rows.length === 0) {
    return `
      <section class="section" aria-labelledby="student-report-heading">
        <div class="section__header">
          <h2 class="section__title" id="student-report-heading">Student-wise activity report</h2>
        </div>
        <div class="empty-inline" data-testid="student-report-empty">
          No enrolled students match these filters.
        </div>
      </section>
    `;
  }

  return `
    <section class="section" aria-labelledby="student-report-heading">
      <div class="section__header">
        <h2 class="section__title" id="student-report-heading">Student-wise activity report</h2>
      </div>
      <div class="table-scroll">
        <table class="data-table" data-testid="student-report-table">
          <caption class="visually-hidden">Per-student activity and meeting hours</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Batch / stream</th>
              <th scope="col">Activity hours</th>
              <th scope="col">Activity P / A</th>
              <th scope="col">Meeting hours</th>
              <th scope="col">Meeting P / A</th>
            </tr>
          </thead>
          <tbody>
            ${report.rows
              .map(
                (row) => `
                <tr data-testid="student-report-row" data-student-id="${row.student.id}">
                  <td>
                    <span class="attendance-student">${escapeHtml(row.student.name)}</span>
                    <span class="attendance-enrollment">${escapeHtml(row.student.enrollmentNumber)}</span>
                  </td>
                  <td>
                    ${escapeHtml(row.enrollment.batchLabel)}
                    ${row.enrollment.stream ? `<span class="attendance-enrollment">${escapeHtml(row.enrollment.stream)}</span>` : ''}
                  </td>
                  <td data-testid="student-activity-hours">${formatMinutesAsHours(row.activityMinutes)}</td>
                  <td>${row.activityPresentCount} / ${row.activityAbsentCount}</td>
                  <td data-testid="student-meeting-hours">${formatMinutesAsHours(row.meetingMinutes)}</td>
                  <td>${row.meetingPresentCount} / ${row.meetingAbsentCount}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Totals</th>
              <td>${report.rows.length} students</td>
              <td data-testid="student-activity-total">${formatMinutesAsHours(report.totals.activityMinutes)}</td>
              <td>${report.totals.activityPresentCount} / ${report.totals.activityAbsentCount}</td>
              <td data-testid="student-meeting-total">${formatMinutesAsHours(report.totals.meetingMinutes)}</td>
              <td>${report.totals.meetingPresentCount} / ${report.totals.meetingAbsentCount}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  `;
}

function sessionRoster(
  entries: readonly {
    student: Student;
    enrollment: StudentEnrollment;
    status: 'present' | 'absent' | 'unmarked';
  }[],
): string {
  if (entries.length === 0) {
    return `<p class="form-help">No students are enrolled in this academic year.</p>`;
  }
  return `
    <details class="roster-disclosure">
      <summary>Student marks</summary>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Batch</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            ${entries
              .map(
                (entry) => `
                <tr data-testid="report-roster-row" data-student-id="${entry.student.id}">
                  <td>${escapeHtml(entry.student.name)}</td>
                  <td>${escapeHtml(entry.enrollment.batchLabel)}</td>
                  <td>${entry.status === 'present' ? 'Present' : entry.status === 'absent' ? 'Absent' : 'Unmarked'}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </details>
  `;
}

function sessionReportTab(view: ReportsView): string {
  const report = view.sessionReport;
  if (report.rows.length === 0) {
    return `
      <section class="section" aria-labelledby="session-report-heading">
        <div class="section__header">
          <h2 class="section__title" id="session-report-heading">Activity/session attendance</h2>
        </div>
        <div class="empty-inline" data-testid="session-report-empty">
          No sessions match these filters.
        </div>
      </section>
    `;
  }

  return `
    <section class="section" aria-labelledby="session-report-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="session-report-heading">Activity/session attendance</h2>
          <span class="section__meta">${report.rows.length} sessions · ${report.totals.present} present · ${report.totals.absent} absent · ${report.totals.unmarked} unmarked</span>
        </div>
      </div>
      ${report.rows
        .map(
          (row) => `
          <article class="definition-card" data-testid="session-report-row" data-session-id="${row.session.id}">
            <div class="definition-card__head">
              <span class="badge badge--muted">${formatDateOnly(row.session.date)}</span>
              <span class="badge">${escapeHtml(ACTIVITY_TYPE_LABELS[row.activityType])}</span>
              <span class="badge badge--muted">${formatMinutesAsHours(row.session.minutes)}</span>
            </div>
            <h3 class="definition-card__title">${escapeHtml(row.activity.name)}</h3>
            <p class="definition-card__support">
              ${row.session.description ? `${escapeHtml(row.session.description)} · ` : ''}${row.mainActivity && row.mainActivity.id !== row.activity.id ? `Main event: ${escapeHtml(row.mainActivity.name)}` : ''}
            </p>
            ${countBadges(row.counts)}
            ${sessionRoster(row.entries)}
          </article>`,
        )
        .join('')}
    </section>
  `;
}

function meetingReportTab(view: ReportsView): string {
  const report = view.meetingReport;
  if (report.rows.length === 0) {
    return `
      <section class="section" aria-labelledby="meeting-report-heading">
        <div class="section__header">
          <h2 class="section__title" id="meeting-report-heading">Meeting-wise attendance</h2>
        </div>
        <div class="empty-inline" data-testid="meeting-report-empty">
          No regular meetings match these filters.
        </div>
      </section>
    `;
  }

  return `
    <section class="section" aria-labelledby="meeting-report-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="meeting-report-heading">Meeting-wise attendance</h2>
          <span class="section__meta">${report.rows.length} meetings · ${report.totals.present} present · ${report.totals.absent} absent · ${report.totals.unmarked} unmarked</span>
        </div>
      </div>
      ${report.rows
        .map(
          (row) => `
          <article class="definition-card" data-testid="meeting-report-row" data-meeting-id="${row.meeting.id}">
            <div class="definition-card__head">
              <span class="badge badge--muted">${formatDateOnly(row.meeting.date)}</span>
              ${row.meeting.durationMinutes === null ? `<span class="badge badge--muted">No duration</span>` : `<span class="badge badge--muted">${formatMinutesAsHours(row.meeting.durationMinutes)}</span>`}
              ${row.meeting.contributesToPlan ? `<span class="badge badge--active">Plan hours</span>` : ''}
              ${row.meeting.awardsStudentHours ? `<span class="badge badge--custom">Student hours</span>` : ''}
            </div>
            <h3 class="definition-card__title">${escapeHtml(row.meeting.title)}</h3>
            <p class="definition-card__support">
              ${
                row.linkedActivity
                  ? `Linked to ${escapeHtml(row.linkedActivity.name)}${row.mainActivity && row.mainActivity.id !== row.linkedActivity.id ? ` · ${escapeHtml(row.mainActivity.name)}` : ''}`
                  : 'Not linked to an activity'
              }
            </p>
            ${countBadges(row.counts)}
            ${sessionRoster(row.entries)}
          </article>`,
        )
        .join('')}
    </section>
  `;
}

export function renderReports(view: ReportsView): string {
  const typeChoices: readonly { value: ActivityType; label: string }[] = [
    { value: 'orientation', label: ACTIVITY_TYPE_LABELS.orientation },
    { value: 'community_service', label: ACTIVITY_TYPE_LABELS.community_service },
    { value: 'campus_activities', label: ACTIVITY_TYPE_LABELS.campus_activities },
  ];

  return `
    <div class="page page--reports" data-testid="reports-page">
      <header class="page-heading">
        <h1 class="page-heading__title">Reports</h1>
      </header>

      ${
        view.loadError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Report data could not be read</p>
                <p class="callout__body">${escapeHtml(view.loadError)}</p>
              </div>
            </div>`
          : ''
      }
      ${
        view.loading
          ? `<p class="form-help" role="status">Loading report data from this device…</p>`
          : ''
      }

      <section class="section" aria-labelledby="report-year-heading">
        <div class="section__header">
          <h2 class="section__title" id="report-year-heading">Academic year and filters</h2>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">No academic year exists yet. Create one from the action plan first.</div>`
            : `<div class="select-row">
                <label class="field-label" for="reports-year-select">Academic year</label>
                <select class="select-field" id="reports-year-select" data-testid="reports-year-select">
                  ${view.years
                    .map(
                      (year) =>
                        `<option value="${year.id}" ${view.selectedYear?.id === year.id ? 'selected' : ''}>${escapeHtml(year.label)} · ${year.status === 'archived' ? 'archived' : 'active'}</option>`,
                    )
                    .join('')}
                </select>
              </div>`
        }
        ${!view.plan && view.selectedYear ? `<div class="callout callout--error" role="alert"><span class="callout__icon">${icon('error')}</span><p class="callout__body">This year has no action plan record, so activity reports cannot be derived.</p></div>` : ''}
        <div class="filter-grid">
          ${dateField({
            id: 'reports-from-date',
            filter: 'fromDate',
            label: 'From date (optional)',
            value: view.filters.fromDate,
          })}
          ${dateField({
            id: 'reports-to-date',
            filter: 'toDate',
            label: 'To date (optional)',
            value: view.filters.toDate,
            error: view.filterErrors.toDate,
          })}
          ${selectField({
            id: 'reports-activity-type',
            filter: 'activityType',
            label: 'Activity type',
            value: view.filters.activityType ?? '',
            emptyLabel: 'All activity types',
            choices: typeChoices,
          })}
          ${selectField({
            id: 'reports-main-activity',
            filter: 'mainActivityId',
            label: 'Main event',
            value: view.filters.mainActivityId ?? '',
            emptyLabel: 'All main events',
            choices: view.mainActivities.map((activity) => ({
              value: activity.id,
              label: activity.name,
            })),
          })}
          ${selectField({
            id: 'reports-student',
            filter: 'studentId',
            label: 'Student',
            value: view.filters.studentId ?? '',
            emptyLabel: 'All students',
            choices: view.roster.map((entry) => ({
              value: entry.student.id,
              label: `${entry.student.name} · ${entry.student.enrollmentNumber}`,
            })),
          })}
          ${selectField({
            id: 'reports-stream',
            filter: 'stream',
            label: 'Stream',
            value: view.filters.stream ?? '',
            emptyLabel: 'All streams',
            choices: view.streams.map((stream) => ({
              value: stream,
              label: stream,
            })),
          })}
        </div>
        <div class="form-actions">
          <md-text-button data-reports-action="clear-filters" data-testid="clear-report-filters">
            Clear filters
          </md-text-button>
        </div>
        ${appliedFilters(view)}
      </section>

      <section class="section" aria-labelledby="report-export-heading">
        <div class="section__header">
          <h2 class="section__title" id="report-export-heading">Report contents</h2>
        </div>
        <fieldset class="export-fieldset" data-testid="report-sections">
          <legend class="visually-hidden">Report sections</legend>
          ${(
            Object.keys(REPORT_SECTION_LABELS) as ReportSection[]
          )
            .map(
              (section) => `
              <label class="export-check">
                <input type="checkbox" data-report-section="${section}" ${view.sections.includes(section) ? 'checked' : ''} />
                <span>${REPORT_SECTION_LABELS[section]}</span>
              </label>`,
            )
            .join('')}
        </fieldset>
        <div class="form-actions export-actions">
          <md-filled-button type="button" data-export="report-all" data-export-format="xlsx" data-testid="report-export-all">
            ${icon('download', { slot: 'icon' })} Export all sections (Excel)
          </md-filled-button>
          <md-text-button type="button" data-export="section-progress" data-export-format="pdf" data-testid="report-pdf-progress">Progress PDF</md-text-button>
          <md-text-button type="button" data-export="section-sessions" data-export-format="pdf" data-testid="report-pdf-sessions">Sessions PDF</md-text-button>
          <md-text-button type="button" data-export="section-funds" data-export-format="pdf" data-testid="report-pdf-funds">Funds PDF</md-text-button>
          <md-text-button type="button" data-export="section-expenses" data-export-format="pdf" data-testid="report-pdf-expenses">Expenses PDF</md-text-button>
        </div>
        ${view.tab === 'students' ? reportExportOptions() : ''}
        ${exportControls({
          target: `report-${view.tab}`,
          testId: 'report-export-actions',
          help: 'Individual PDF or Excel of the selected tab.',
        })}
      </section>

      <div class="tab-bar" role="tablist" aria-label="Report type">
        <button
          type="button"
          role="tab"
          class="tab-button ${view.tab === 'students' ? 'tab-button--active' : ''}"
          aria-selected="${view.tab === 'students'}"
          data-reports-action="tab-students"
          data-testid="reports-tab-students"
        >Student hours</button>
        <button
          type="button"
          role="tab"
          class="tab-button ${view.tab === 'sessions' ? 'tab-button--active' : ''}"
          aria-selected="${view.tab === 'sessions'}"
          data-reports-action="tab-sessions"
          data-testid="reports-tab-sessions"
        >Session attendance</button>
        <button
          type="button"
          role="tab"
          class="tab-button ${view.tab === 'meetings' ? 'tab-button--active' : ''}"
          aria-selected="${view.tab === 'meetings'}"
          data-reports-action="tab-meetings"
          data-testid="reports-tab-meetings"
        >Meeting attendance</button>
      </div>

      ${
        view.tab === 'students'
          ? studentReportTab(view)
          : view.tab === 'sessions'
            ? sessionReportTab(view)
            : meetingReportTab(view)
      }

    </div>
  `;
}
