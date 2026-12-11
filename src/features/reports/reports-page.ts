import {
  ACTIVITY_TYPE_LABELS,
  type AcademicYear,
} from '../../domain/action-plan';
import type { Activity } from '../../domain/activity';
import type { ExpenseCategory, FinancialStatement } from '../../domain/finance';
import type { FinancialTransaction } from '../../domain/finance';
import type {
  MeetingAttendanceReport,
  SessionAttendanceReport,
  StudentHoursReport,
} from '../../domain/student-hours';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';
import { formatPaiseAsRupees } from '../../shared/money';
import {
  REPORT_LANGUAGE_LABELS,
  reportText,
  type ReportLanguage,
} from '../../shared/report-language';

export type ReportsTab = 'sessions' | 'attendance' | 'meetings' | 'finance';

/**
 * Reports always show the complete current (active) academic year. There are
 * no filters, year choices or section options to configure.
 */
export interface ReportsView {
  selectedYear: AcademicYear | null;
  language: ReportLanguage;
  tab: ReportsTab;
  studentReport: StudentHoursReport;
  sessionReport: SessionAttendanceReport;
  meetingReport: MeetingAttendanceReport;
  /** Complete-year finance data for the finance tab and its export. */
  activities: readonly Activity[];
  expenseCategories: readonly ExpenseCategory[];
  transactions: readonly FinancialTransaction[];
  statement: FinancialStatement | null;
  loading: boolean;
  loadError: string | null;
}

function languageSelect(view: ReportsView): string {
  const options = (Object.keys(REPORT_LANGUAGE_LABELS) as ReportLanguage[])
    .map(
      (language) =>
        `<option value="${language}" ${view.language === language ? 'selected' : ''}>${escapeHtml(REPORT_LANGUAGE_LABELS[language])}</option>`,
    )
    .join('');
  return `
    <div class="select-row">
      <label class="field-label" for="reports-language">${escapeHtml(reportText('language', view.language))}</label>
      <select class="select-field" id="reports-language" data-testid="report-language" data-report-language>
        ${options}
      </select>
    </div>
  `;
}

function exportButtons(view: ReportsView): string {
  const target =
    view.tab === 'sessions'
      ? 'report-sessions'
      : view.tab === 'attendance'
        ? 'report-attendance'
        : view.tab === 'meetings'
          ? 'report-meetings'
          : 'report-finance';
  return `
    <div class="form-actions export-actions" data-testid="report-export-actions">
      <md-outlined-button type="button" data-export="${target}" data-export-format="xlsx" data-testid="report-export-excel">
        ${icon('download', { slot: 'icon' })}
        ${escapeHtml(reportText('exportExcel', view.language))}
      </md-outlined-button>
      <md-outlined-button type="button" data-export="${target}" data-export-format="pdf" data-testid="report-export-pdf">
        ${escapeHtml(reportText('exportPdf', view.language))}
      </md-outlined-button>
    </div>
  `;
}

function sessionsTab(view: ReportsView): string {
  const lang = view.language;
  const report = view.sessionReport;
  if (report.rows.length === 0) {
    return `<div class="empty-inline" data-testid="session-report-empty">${escapeHtml(reportText('noSessions', lang))}</div>`;
  }
  const totalMinutes = report.rows.reduce((sum, row) => sum + row.session.minutes, 0);
  return `
    <div class="table-scroll">
      <table class="data-table" data-testid="session-report-table">
        <thead>
          <tr>
            <th scope="col">${escapeHtml(reportText('date', lang))}</th>
            <th scope="col">${escapeHtml(reportText('activity', lang))}</th>
            <th scope="col">${escapeHtml(reportText('activityType', lang))}</th>
            <th scope="col">${escapeHtml(reportText('session', lang))}</th>
            <th scope="col">${escapeHtml(reportText('description', lang))}</th>
            <th scope="col">${escapeHtml(reportText('hours', lang))}</th>
          </tr>
        </thead>
        <tbody>
          ${report.rows
            .map(
              (row) => `
              <tr data-testid="session-report-row" data-session-id="${row.session.id}">
                <td>${formatDateOnly(row.session.date)}</td>
                <td>${escapeHtml(row.activity.name)}</td>
                <td>${escapeHtml(ACTIVITY_TYPE_LABELS[row.activityType])}</td>
                <td>${escapeHtml(row.session.description)}</td>
                <td>${escapeHtml(row.activity.description)}</td>
                <td>${formatMinutesAsHours(row.session.minutes)}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">${escapeHtml(reportText('totals', lang))}</th>
            <td>${report.rows.length} ${escapeHtml(reportText('sessions', lang))}</td>
            <td></td>
            <td></td>
            <td></td>
            <td>${formatMinutesAsHours(totalMinutes)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;
}

function attendanceTab(view: ReportsView): string {
  const lang = view.language;
  const report = view.studentReport;
  if (report.rows.length === 0) {
    return `<div class="empty-inline" data-testid="student-report-empty">${escapeHtml(reportText('noStudents', lang))}</div>`;
  }
  return `
    <div class="table-scroll">
      <table class="data-table" data-testid="student-report-table">
        <thead>
          <tr>
            <th scope="col">${escapeHtml(reportText('student', lang))}</th>
            <th scope="col">${escapeHtml(reportText('enrollmentNumber', lang))}</th>
            <th scope="col">${escapeHtml(reportText('batch', lang))}</th>
            <th scope="col">${escapeHtml(reportText('grade', lang))}</th>
            <th scope="col">${escapeHtml(reportText('stream', lang))}</th>
            <th scope="col">${escapeHtml(reportText('activityHours', lang))}</th>
            <th scope="col">${escapeHtml(reportText('activityPA', lang))}</th>
            <th scope="col">${escapeHtml(reportText('meetingHours', lang))}</th>
            <th scope="col">${escapeHtml(reportText('meetingPA', lang))}</th>
          </tr>
        </thead>
        <tbody>
          ${report.rows
            .map(
              (row) => `
              <tr data-testid="student-report-row" data-student-id="${row.student.id}">
                <td>${escapeHtml(row.student.name)}</td>
                <td>${escapeHtml(row.student.enrollmentNumber)}</td>
                <td>${escapeHtml(row.enrollment.batchLabel)}</td>
                <td>${escapeHtml(row.enrollment.grade)}</td>
                <td>${escapeHtml(row.enrollment.stream)}</td>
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
            <th scope="row">${escapeHtml(reportText('totals', lang))}</th>
            <td>${report.rows.length} ${escapeHtml(reportText('students', lang))}</td>
            <td></td>
            <td></td>
            <td></td>
            <td data-testid="student-activity-total">${formatMinutesAsHours(report.totals.activityMinutes)}</td>
            <td>${report.totals.activityPresentCount} / ${report.totals.activityAbsentCount}</td>
            <td data-testid="student-meeting-total">${formatMinutesAsHours(report.totals.meetingMinutes)}</td>
            <td>${report.totals.meetingPresentCount} / ${report.totals.meetingAbsentCount}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;
}

function meetingsTab(view: ReportsView): string {
  const lang = view.language;
  const report = view.meetingReport;
  if (report.rows.length === 0) {
    return `<div class="empty-inline" data-testid="meeting-report-empty">${escapeHtml(reportText('noMeetings', lang))}</div>`;
  }
  const totalMinutes = report.rows.reduce(
    (sum, row) => sum + (row.meeting.durationMinutes ?? 0),
    0,
  );
  return `
    <div class="table-scroll">
      <table class="data-table" data-testid="meeting-report-table">
        <thead>
          <tr>
            <th scope="col">${escapeHtml(reportText('date', lang))}</th>
            <th scope="col">${escapeHtml(reportText('meeting', lang))}</th>
            <th scope="col">${escapeHtml(reportText('description', lang))}</th>
            <th scope="col">${escapeHtml(reportText('hours', lang))}</th>
            <th scope="col">${escapeHtml(reportText('present', lang))}</th>
            <th scope="col">${escapeHtml(reportText('absent', lang))}</th>
            <th scope="col">${escapeHtml(reportText('unmarked', lang))}</th>
          </tr>
        </thead>
        <tbody>
          ${report.rows
            .map(
              (row) => `
              <tr data-testid="meeting-report-row" data-meeting-id="${row.meeting.id}">
                <td>${formatDateOnly(row.meeting.date)}</td>
                <td>${escapeHtml(row.meeting.title)}</td>
                <td>${escapeHtml(row.meeting.description)}</td>
                <td>${row.meeting.durationMinutes === null ? '' : formatMinutesAsHours(row.meeting.durationMinutes)}</td>
                <td>${row.counts.present}</td>
                <td>${row.counts.absent}</td>
                <td>${row.counts.unmarked}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">${escapeHtml(reportText('totals', lang))}</th>
            <td>${report.rows.length} ${escapeHtml(reportText('meetings', lang))}</td>
            <td></td>
            <td>${formatMinutesAsHours(totalMinutes)}</td>
            <td>${report.totals.present}</td>
            <td>${report.totals.absent}</td>
            <td>${report.totals.unmarked}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;
}

function financeTab(view: ReportsView): string {
  const lang = view.language;
  const statement = view.statement;
  if (!statement) {
    return `<div class="empty-inline" data-testid="finance-report-empty">${escapeHtml(reportText('noTransactions', lang))}</div>`;
  }
  const activityById = new Map(view.activities.map((activity) => [activity.id, activity]));
  return `
    <div class="stat-grid" data-testid="finance-report-totals">
      <div class="stat-card">
        <span class="stat-card__value">${formatPaiseAsRupees(statement.totals.incomingPaise)}</span>
        <span class="stat-card__label">${escapeHtml(reportText('incoming', lang))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-card__value">${formatPaiseAsRupees(statement.totals.outgoingPaise)}</span>
        <span class="stat-card__label">${escapeHtml(reportText('outgoing', lang))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-card__value">${formatPaiseAsRupees(statement.totals.netFlowPaise)}</span>
        <span class="stat-card__label">${escapeHtml(reportText('netRecordedFlow', lang))}</span>
      </div>
    </div>
    ${
      statement.rows.length === 0
        ? `<div class="empty-inline" data-testid="finance-report-empty">${escapeHtml(reportText('noTransactions', lang))}</div>`
        : ''
    }
    <div class="table-scroll">
      <table class="data-table" data-testid="finance-report-table">
        <thead>
          <tr>
            <th scope="col">${escapeHtml(reportText('date', lang))}</th>
            <th scope="col">${escapeHtml(reportText('direction', lang))}</th>
            <th scope="col">${escapeHtml(reportText('activity', lang))}</th>
            <th scope="col">${escapeHtml(reportText('description', lang))}</th>
            <th scope="col">${escapeHtml(reportText('amount', lang))}</th>
          </tr>
        </thead>
        <tbody>
          ${statement.rows
            .map(({ transaction }) => {
              const activity = transaction.activityId
                ? activityById.get(transaction.activityId)
                : undefined;
              return `
              <tr data-testid="finance-report-row" data-transaction-id="${transaction.id}">
                <td>${formatDateOnly(transaction.transactionDate)}</td>
                <td>${transaction.direction === 'incoming' ? escapeHtml(reportText('incoming', lang)) : escapeHtml(reportText('outgoing', lang))}</td>
                <td>${escapeHtml(activity?.name ?? '')}</td>
                <td>${escapeHtml(transaction.description)}</td>
                <td>${formatPaiseAsRupees(transaction.amountPaise)}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

const TAB_KEYS = {
  sessions: 'sessionsReport',
  attendance: 'attendanceReport',
  meetings: 'meetingsReport',
  finance: 'financeReport',
} as const;

export function renderReports(view: ReportsView): string {
  const lang = view.language;
  const tabs = (Object.keys(TAB_KEYS) as ReportsTab[])
    .map(
      (tab) => `
        <button
          type="button"
          role="tab"
          class="tab-button ${view.tab === tab ? 'tab-button--active' : ''}"
          aria-selected="${view.tab === tab}"
          data-reports-action="tab-${tab}"
          data-testid="reports-tab-${tab}"
        >${escapeHtml(reportText(TAB_KEYS[tab], lang))}</button>`,
    )
    .join('');

  return `
    <div class="page page--reports" data-testid="reports-page">
      <header class="page-heading">
        <h1 class="page-heading__title">${escapeHtml(reportText('reports', lang))}</h1>
        ${
          view.selectedYear
            ? `<span class="badge" data-testid="reports-current-year">${escapeHtml(reportText('currentAcademicYear', lang))}: ${escapeHtml(view.selectedYear.label)}</span>`
            : ''
        }
      </header>

      ${languageSelect(view)}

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

      ${
        !view.selectedYear && !view.loading
          ? `<div class="empty-inline" data-testid="reports-no-year">${escapeHtml(reportText('noCurrentYear', lang))}</div>`
          : ''
      }

      ${view.selectedYear ? exportButtons(view) : ''}

      <div class="tab-bar" role="tablist" aria-label="${escapeHtml(reportText('reports', lang))}">
        ${tabs}
      </div>

      ${
        view.tab === 'sessions'
          ? sessionsTab(view)
          : view.tab === 'attendance'
            ? attendanceTab(view)
            : view.tab === 'meetings'
              ? meetingsTab(view)
              : financeTab(view)
      }
    </div>
  `;
}
