import {
  ACTIVITY_TYPE_LABELS,
  type AcademicYear,
  type ActionPlan,
} from '../../domain/action-plan';
import type { Activity, ActivitySession } from '../../domain/activity';
import {
  ATTENDANCE_STATUS_LABELS,
  countAttendance,
  type ActivityAttendance,
  type Meeting,
  type MeetingAttendance,
} from '../../domain/attendance';
import type { Student, StudentEnrollment } from '../../domain/student';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import { formatDateOnly } from '../../shared/date';
import { formatMinutesAsHourInput, formatMinutesAsHours } from '../../shared/duration';
import { escapeHtml } from '../../shared/html';
import { icon } from '../../shared/icons';

export interface AttendanceRosterRow {
  student: Student;
  enrollment: StudentEnrollment;
}

export interface AttendanceView {
  years: readonly AcademicYear[];
  selectedYear: AcademicYear | null;
  plan: ActionPlan | null;
  activities: readonly Activity[];
  subActivities: readonly Activity[];
  sessions: readonly ActivitySession[];
  selectedSubActivity: Activity | null;
  selectedSession: ActivitySession | null;
  roster: readonly AttendanceRosterRow[];
  activityAttendance: readonly ActivityAttendance[];
  meetings: readonly Meeting[];
  meetingAttendance: readonly MeetingAttendance[];
  tab: 'sessions' | 'meetings';
  loading: boolean;
  loadError: string | null;
  saving: boolean;
  fieldErrors: Record<string, string>;
  status: PlanStatusMessage | null;
  creatingMeeting: boolean;
  editingMeetingId: string | null;
  confirmingDeleteMeetingId: string | null;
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
    <div class="callout callout--${status.tone}" role="${role}" data-attendance-status>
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

function countBadges(
  studentIds: readonly string[],
  rows: readonly { studentId: string; status: 'present' | 'absent' }[],
): string {
  const counts = countAttendance(studentIds, rows);
  return `
    <div class="attendance-counts" data-testid="attendance-counts">
      <span class="badge badge--active">${counts.present} present</span>
      <span class="badge badge--muted">${counts.absent} absent</span>
      <span class="badge badge--muted">${counts.unmarked} unmarked</span>
    </div>
  `;
}

function attendanceRoster(options: {
  action: 'mark-activity' | 'mark-meeting';
  clearAction: 'clear-activity' | 'clear-meeting';
  ownerName: string;
  ownerAttribute: 'data-session-id' | 'data-meeting-id';
  ownerId: string;
  roster: readonly AttendanceRosterRow[];
  rows: readonly { studentId: string; status: 'present' | 'absent' }[];
  readOnly: boolean;
}): string {
  const { roster } = options;
  if (roster.length === 0) {
    return `<div class="empty-inline">No students are enrolled in this academic year yet. Add them on the Students page first.</div>`;
  }
  const byStudent = new Map(
    options.rows.map((row) => [row.studentId, row.status]),
  );
  const owner = `${options.ownerAttribute}="${options.ownerId}"`;

  return `
    ${countBadges(
      roster.map((row) => row.student.id),
      options.rows,
    )}
    <div class="table-scroll">
      <table class="data-table attendance-table" data-testid="attendance-roster">
        <caption class="visually-hidden">Attendance for ${escapeHtml(options.ownerName)}</caption>
        <thead>
          <tr>
            <th scope="col">Student</th>
            <th scope="col">Batch</th>
            <th scope="col">Status</th>
            <th scope="col"><span class="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          ${roster
            .map(({ student, enrollment }) => {
              const status = byStudent.get(student.id) ?? null;
              return `
              <tr data-testid="attendance-row" data-student-id="${student.id}">
                <td>
                  <span class="attendance-student">${escapeHtml(student.name)}</span>
                  <span class="attendance-enrollment">${escapeHtml(student.enrollmentNumber)}</span>
                </td>
                <td>${escapeHtml(enrollment.batchLabel)}</td>
                <td>
                  ${
                    status
                      ? `<span class="badge ${status === 'present' ? 'badge--active' : 'badge--muted'}" data-testid="attendance-mark">${ATTENDANCE_STATUS_LABELS[status]}</span>`
                      : `<span class="badge badge--muted" data-testid="attendance-mark">Unmarked</span>`
                  }
                </td>
                <td>
                  <div class="attendance-actions">
                    <md-text-button
                      data-attendance-action="${options.action}"
                      ${owner}
                      data-student-id="${student.id}"
                      data-status="present"
                      ${options.readOnly ? 'disabled' : ''}
                    >Present</md-text-button>
                    <md-text-button
                      data-attendance-action="${options.action}"
                      ${owner}
                      data-student-id="${student.id}"
                      data-status="absent"
                      ${options.readOnly ? 'disabled' : ''}
                    >Absent</md-text-button>
                    <md-text-button
                      data-attendance-action="${options.clearAction}"
                      ${owner}
                      data-student-id="${student.id}"
                      ${options.readOnly || !status ? 'disabled' : ''}
                    >Clear</md-text-button>
                  </div>
                </td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function sessionsTab(view: AttendanceView): string {
  const readOnly = view.selectedYear?.status !== 'active';
  const dayEnrollmentCount = view.roster.length;
  const activityOptions = view.subActivities
    .map(
      (activity) =>
        `<option value="${activity.id}" ${view.selectedSubActivity?.id === activity.id ? 'selected' : ''}>${escapeHtml(activity.name)}</option>`,
    )
    .join('');
  const sessionOptions = view.sessions
    .map(
      (session) =>
        `<option value="${session.id}" ${view.selectedSession?.id === session.id ? 'selected' : ''}>${formatDateOnly(session.date)} · ${formatMinutesAsHours(session.minutes)}</option>`,
    )
    .join('');

  if (view.subActivities.length === 0) {
    return `
      <section class="section" aria-labelledby="sessions-heading">
        <div class="section__header">
          <h2 class="section__title" id="sessions-heading">Subactivity session attendance</h2>
        </div>
        <div class="callout callout--info" role="status">
          <span class="callout__icon">${icon('info')}</span>
          <p class="callout__body">
            No subactivities exist in this year's plan yet. Attendance is recorded
            only for subactivity sessions, never for a main activity. Add a
            subactivity on the Activities page first.
          </p>
        </div>
      </section>
    `;
  }

  return `
    <section class="section" aria-labelledby="sessions-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="sessions-heading">Subactivity session attendance</h2>
          <span class="section__meta">Attendance is stored per student per session</span>
        </div>
      </div>
      <div class="select-row">
        <label class="field-label" for="attendance-subactivity-select">Subactivity</label>
        <select
          class="select-field"
          id="attendance-subactivity-select"
          data-testid="attendance-subactivity-select"
        >${activityOptions}</select>
        <label class="field-label" for="attendance-session-select">Session</label>
        ${
          view.sessions.length > 0
            ? `<select
                class="select-field"
                id="attendance-session-select"
                data-testid="attendance-session-select"
              >${sessionOptions}</select>`
            : `<p class="form-help">This subactivity has no dated sessions yet. Add a session on the Activities page.</p>`
        }
      </div>
      ${
        view.selectedSession && view.selectedSubActivity
          ? `<div class="attendance-panel" data-testid="session-attendance-panel">
              <div class="attendance-panel__head">
                <div>
                  <h3 class="form-title">${escapeHtml(view.selectedSubActivity.name)}</h3>
                  <p class="form-help">
                    ${formatDateOnly(view.selectedSession.date)} ·
                    ${formatMinutesAsHours(view.selectedSession.minutes)} recorded
                  </p>
                </div>
                <md-text-button
                  data-attendance-action="clear-session"
                  data-session-id="${view.selectedSession.id}"
                  ${readOnly ? 'disabled' : ''}
                >Clear session</md-text-button>
              </div>
              ${attendanceRoster({
                action: 'mark-activity',
                clearAction: 'clear-activity',
                ownerName: `${view.selectedSubActivity.name} on ${formatDateOnly(view.selectedSession.date)}`,
                ownerAttribute: 'data-session-id',
                ownerId: view.selectedSession.id,
                roster: view.roster,
                rows: view.activityAttendance,
                readOnly,
              })}
              <p class="form-help">
                ${dayEnrollmentCount} students enrolled this year. Attendance never
                changes activity hours, and a main activity cannot hold attendance.
                Parent and child sessions both count toward activity-type hours.
              </p>
            </div>`
          : `<div class="empty-inline">Pick a subactivity session to mark attendance.</div>`
      }
    </section>
  `;
}

function meetingForm(view: AttendanceView, editing: Meeting | null): string {
  const activityOptions = view.activities
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(
      (activity) =>
        `<option value="${activity.id}" ${editing?.linkedActivityId === activity.id ? 'selected' : ''}>${escapeHtml(activity.name)} · ${ACTIVITY_TYPE_LABELS[activity.activityType]}</option>`,
    )
    .join('');
  const sessionOptions = view.sessions
    .slice()
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((session) => {
      const owner = view.activities.find(
        (activity) => activity.id === session.activityId,
      );
      return `<option value="${session.id}" ${editing?.linkedSessionId === session.id ? 'selected' : ''}>${escapeHtml(owner?.name ?? 'Session')} · ${formatDateOnly(session.date)}</option>`;
    })
    .join('');

  return `
    <form
      class="stack-form"
      data-attendance-form="meeting"
      ${editing ? `data-meeting-id="${editing.id}"` : ''}
      data-testid="meeting-form"
      novalidate
    >
      <h3 class="form-title">${editing ? 'Edit regular meeting' : 'Record a regular meeting'}</h3>
      ${field('meetingDate', 'Meeting date', editing?.date ?? '', {
        type: 'date',
        required: true,
        error: view.fieldErrors.date,
      })}
      ${field('meetingTitle', 'Title', editing?.title ?? '', {
        maxLength: 160,
        required: true,
        error: view.fieldErrors.title,
      })}
      <label class="field-label" for="meeting-description">Description (optional)</label>
      <textarea
        class="json-field"
        id="meeting-description"
        name="meetingDescription"
        rows="3"
        spellcheck="false"
      >${escapeHtml(editing?.description ?? '')}</textarea>
      ${field(
        'durationHours',
        'Duration in hours (optional)',
        formatMinutesAsHourInput(editing?.durationMinutes ?? null),
        {
          inputMode: 'decimal',
          supportingText: 'Whole minutes are stored. Required for plan or student-hour contribution.',
          error: view.fieldErrors.durationMinutes ?? view.fieldErrors.durationHours,
        },
      )}
      <label class="field-label" for="meeting-activity">Linked activity (optional)</label>
      <select class="select-field" id="meeting-activity" name="linkedActivityId">
        <option value="">No linked activity</option>
        ${activityOptions}
      </select>
      <label class="field-label" for="meeting-session">Linked session (optional)</label>
      <select class="select-field" id="meeting-session" name="linkedSessionId">
        <option value="">No linked session</option>
        ${sessionOptions}
      </select>
      <p class="form-help">
        A meeting is its own record. It only contributes to plan hours when linked
        to an activity and given a duration, and it awards student hours only when
        you tick that option explicitly.
      </p>
      <label class="checkbox-field">
        <input type="checkbox" name="contributesToPlan" ${editing?.contributesToPlan ? 'checked' : ''} />
        <span>Contribute this meeting's duration to activity-plan hours</span>
      </label>
      <label class="checkbox-field">
        <input type="checkbox" name="awardsStudentHours" ${editing?.awardsStudentHours ? 'checked' : ''} />
        <span>Award meeting hours to present students</span>
      </label>
      <div class="form-actions">
        <md-filled-button type="submit" data-testid="save-meeting" ${view.saving ? 'disabled' : ''}>
          ${icon('save', { slot: 'icon' })}
          ${view.saving ? 'Saving…' : editing ? 'Save meeting' : 'Record meeting'}
        </md-filled-button>
        <md-text-button type="button" data-attendance-action="${editing ? 'cancel-edit-meeting' : 'cancel-add-meeting'}">
          Cancel
        </md-text-button>
      </div>
    </form>
  `;
}

function meetingCard(view: AttendanceView, meeting: Meeting): string {
  const readOnly = view.selectedYear?.status !== 'active';
  const attendance = view.meetingAttendance.filter(
    (row) => row.meetingId === meeting.id,
  );
  const linkedActivity = meeting.linkedActivityId
    ? view.activities.find(
        (activity) => activity.id === meeting.linkedActivityId,
      )
    : null;
  const linkedSession = meeting.linkedSessionId
    ? view.sessions.find((session) => session.id === meeting.linkedSessionId)
    : null;

  return `
    <article class="definition-card" data-testid="meeting-card" data-meeting-id="${meeting.id}">
      <div class="definition-card__head">
        <span class="badge badge--muted">${formatDateOnly(meeting.date)}</span>
        ${meeting.contributesToPlan ? `<span class="badge badge--active">Plan hours</span>` : ''}
        ${meeting.awardsStudentHours ? `<span class="badge badge--custom">Student hours</span>` : ''}
      </div>
      <h3 class="definition-card__title">${escapeHtml(meeting.title)}</h3>
      ${meeting.description ? `<p class="definition-card__body">${escapeHtml(meeting.description)}</p>` : ''}
      <p class="definition-card__support">
        ${meeting.durationMinutes === null ? 'No duration recorded' : formatMinutesAsHours(meeting.durationMinutes)}
        ${linkedActivity ? ` · Linked to ${escapeHtml(linkedActivity.name)}` : ' · Not linked to an activity'}
        ${linkedSession ? ` · Session ${formatDateOnly(linkedSession.date)}` : ''}
      </p>
      <div class="definition-card__actions">
        ${
          readOnly
            ? ''
            : `<md-text-button data-attendance-action="start-edit-meeting" data-meeting-id="${meeting.id}">
                Edit
              </md-text-button>
              <md-text-button class="button-danger" data-attendance-action="start-delete-meeting" data-meeting-id="${meeting.id}">
                ${icon('delete', { slot: 'icon' })}
                Delete
              </md-text-button>`
        }
      </div>
      ${
        view.confirmingDeleteMeetingId === meeting.id
          ? `<div class="confirm-card" role="alert">
              <p class="confirm-card__text">
                Delete ${escapeHtml(meeting.title)} and its meeting attendance?
                Activity attendance and activity hours are untouched.
              </p>
              <div class="confirm-card__actions">
                <md-filled-button class="button-danger" data-attendance-action="confirm-delete-meeting" data-meeting-id="${meeting.id}">
                  Delete meeting
                </md-filled-button>
                <md-text-button data-attendance-action="cancel-delete-meeting">Cancel</md-text-button>
              </div>
            </div>`
          : ''
      }
      ${view.editingMeetingId === meeting.id ? meetingForm(view, meeting) : ''}
      <div class="meeting-attendance" data-testid="meeting-attendance">
        ${attendanceRoster({
          action: 'mark-meeting',
          clearAction: 'clear-meeting',
          ownerName: meeting.title,
          ownerAttribute: 'data-meeting-id',
          ownerId: meeting.id,
          roster: view.roster,
          rows: attendance,
          readOnly,
        })}
      </div>
    </article>
  `;
}

function meetingsTab(view: AttendanceView): string {
  const readOnly = view.selectedYear?.status !== 'active';
  return `
    <section class="section" aria-labelledby="meetings-heading">
      <div class="section__header">
        <div>
          <h2 class="section__title" id="meetings-heading">Regular meetings</h2>
          <span class="section__meta">
            Kept separate from activity attendance and plan activities
          </span>
        </div>
        ${
          readOnly
            ? ''
            : `<md-outlined-button data-attendance-action="start-add-meeting" data-testid="start-add-meeting">
                ${icon('add', { slot: 'icon' })}
                Record meeting
              </md-outlined-button>`
        }
      </div>
      ${
        view.creatingMeeting
          ? meetingForm(view, null)
          : ''
      }
      ${
        view.meetings.length === 0
          ? `<div class="empty-inline" data-testid="meetings-empty">
              No regular meetings recorded for this year. Meeting attendance is
              always stored separately from subactivity-session attendance.
            </div>`
          : view.meetings.map((meeting) => meetingCard(view, meeting)).join('')
      }
    </section>
  `;
}

export function renderAttendance(view: AttendanceView): string {
  const tab = view.tab;

  return `
    <div class="page page--attendance" data-testid="attendance-page">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">Attendance</h1>
          <p class="page-heading__support">
            Present or absent per subactivity session, plus a separate register for
            regular meetings.
          </p>
        </div>
        <span class="badge">${view.roster.length} enrolled</span>
      </header>

      ${statusCallout(view.status)}
      ${
        view.loadError
          ? `<div class="callout callout--error" role="alert">
              <span class="callout__icon">${icon('error')}</span>
              <div>
                <p class="callout__title">Attendance data could not be read</p>
                <p class="callout__body">${escapeHtml(view.loadError)}</p>
              </div>
            </div>`
          : ''
      }
      ${
        view.loading
          ? `<p class="form-help" role="status">Loading attendance from this device…</p>`
          : ''
      }

      <section class="section" aria-labelledby="attendance-year-heading">
        <div class="section__header">
          <h2 class="section__title" id="attendance-year-heading">Academic year</h2>
          <span class="section__meta">Archived years are read-only</span>
        </div>
        ${
          view.years.length === 0
            ? `<div class="empty-inline">No academic year exists yet. Create one from the action plan first.</div>`
            : `<div class="select-row">
                <label class="field-label" for="attendance-year-select">View year</label>
                <select class="select-field" id="attendance-year-select" data-testid="attendance-year-select">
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
                <p class="callout__body">This year has no action plan record.</p>
              </div>`
            : ''
        }
        ${
          view.selectedYear?.status !== 'active'
            ? `<div class="callout callout--info" role="status">
                <span class="callout__icon">${icon('lock')}</span>
                <p class="callout__body">
                  This year is archived. Attendance remains readable and history is
                  preserved, but marks are read-only until the year is reopened for
                  correction.
                </p>
              </div>`
            : ''
        }
      </section>

      <div class="tab-bar" role="tablist" aria-label="Attendance register">
        <button
          type="button"
          role="tab"
          class="tab-button ${tab === 'sessions' ? 'tab-button--active' : ''}"
          aria-selected="${tab === 'sessions'}"
          data-attendance-action="tab-sessions"
          data-testid="attendance-tab-sessions"
        >Session attendance</button>
        <button
          type="button"
          role="tab"
          class="tab-button ${tab === 'meetings' ? 'tab-button--active' : ''}"
          aria-selected="${tab === 'meetings'}"
          data-attendance-action="tab-meetings"
          data-testid="attendance-tab-meetings"
        >Regular meetings</button>
      </div>

      ${tab === 'sessions' ? sessionsTab(view) : meetingsTab(view)}

      <footer class="page-footer">
        ${icon('lock')} Activity attendance is unique per student and subactivity
        session. Meeting attendance is stored separately and never mixed into
        activity hours.
      </footer>
    </div>
  `;
}
