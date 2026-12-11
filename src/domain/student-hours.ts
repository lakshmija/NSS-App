/**
 * Per-student hour derivation and attendance report projections.
 *
 * Two independent measures are derived here and never added together:
 *
 * - activity minutes: Present attendance at any recorded activity session;
 * - meeting minutes: Present attendance at meetings that have a duration and an
 *   explicit student-hour award.
 *
 * Sessions are the attendance unit, whether their activity is a root activity
 * or a legacy subactivity. Absent earns zero, unmarked earns zero and there is
 * no partial attendance. The module is pure: no DOM, Lit, Dexie or browser
 * imports.
 */
import {
  ACTIVITY_TYPE_LABELS,
  type ActivityType,
} from './action-plan';
import type { Activity, ActivitySession } from './activity';
import {
  countAttendance,
  type ActivityAttendance,
  type AttendanceCounts,
  type AttendanceStatus,
  type Meeting,
  type MeetingAttendance,
} from './attendance';
import {
  compareStudents,
  type Student,
  type StudentEnrollment,
} from './student';

export type AttendanceReportStatus = AttendanceStatus | 'unmarked';

export interface ReportFilters {
  /** Inclusive date-only lower bound, or null. */
  fromDate: string | null;
  /** Inclusive date-only upper bound, or null. */
  toDate: string | null;
  activityType: ActivityType | null;
  /** A main activity id; its subactivities and linked meetings are included. */
  mainActivityId: string | null;
  studentId: string | null;
  stream: string | null;
}

export function emptyReportFilters(): ReportFilters {
  return {
    fromDate: null,
    toDate: null,
    activityType: null,
    mainActivityId: null,
    studentId: null,
    stream: null,
  };
}

export interface ReportSource {
  actionPlanId: string | null;
  academicYearId: string;
  activities: readonly Activity[];
  sessions: readonly ActivitySession[];
  attendance: readonly ActivityAttendance[];
  meetings: readonly Meeting[];
  meetingAttendance: readonly MeetingAttendance[];
  students: readonly Student[];
  enrollments: readonly StudentEnrollment[];
  filters: ReportFilters;
}

export interface RosterEntry {
  student: Student;
  enrollment: StudentEnrollment;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function inDateRange(
  date: string,
  filters: Pick<ReportFilters, 'fromDate' | 'toDate'>,
): boolean {
  if (filters.fromDate && date < filters.fromDate) return false;
  if (filters.toDate && date > filters.toDate) return false;
  return true;
}

/** True when the filter set narrows activity or meeting participation. */
export function hasActivityFilters(filters: ReportFilters): boolean {
  return filters.activityType !== null || filters.mainActivityId !== null;
}

function matchesActivityFilters(
  activity: Activity,
  filters: ReportFilters,
): boolean {
  if (filters.activityType && activity.activityType !== filters.activityType) {
    return false;
  }
  if (filters.mainActivityId) {
    const mainId = activity.parentActivityId ?? activity.id;
    if (mainId !== filters.mainActivityId) return false;
  }
  return true;
}

/** A roster restricted to the selected year, stream and student filters. */
export function buildReportRoster(source: ReportSource): RosterEntry[] {
  const enrollmentByStudent = new Map(
    source.enrollments
      .filter((enrollment) => enrollment.academicYearId === source.academicYearId)
      .map((enrollment) => [enrollment.studentId, enrollment]),
  );
  const stream = source.filters.stream ? normalize(source.filters.stream) : null;

  return source.students
    .filter((student) => enrollmentByStudent.has(student.id))
    .filter(
      (student) => !source.filters.studentId || student.id === source.filters.studentId,
    )
    .map((student) => ({
      student,
      enrollment: enrollmentByStudent.get(student.id)!,
    }))
    .filter(({ enrollment }) => !stream || normalize(enrollment.stream) === stream)
    .sort((left, right) => compareStudents(left.student, right.student));
}

function activityMap(source: ReportSource): Map<string, Activity> {
  return new Map(
    source.activities
      .filter(
        (activity) =>
          !source.actionPlanId || activity.actionPlanId === source.actionPlanId,
      )
      .map((activity) => [activity.id, activity]),
  );
}

function sessionMap(source: ReportSource): Map<string, ActivitySession> {
  return new Map(source.sessions.map((session) => [session.id, session]));
}

/** Whether a meeting belongs to the selected activity filters, if any. */
function meetingMatchesActivityFilters(
  meeting: Meeting,
  activities: Map<string, Activity>,
  filters: ReportFilters,
): boolean {
  if (!hasActivityFilters(filters)) return true;
  if (!meeting.linkedActivityId) return false;
  const activity = activities.get(meeting.linkedActivityId);
  return activity ? matchesActivityFilters(activity, filters) : false;
}

/** Meeting minutes count only with a duration and an explicit award flag. */
export function meetingAwardsStudentMinutes(meeting: Meeting): boolean {
  return meeting.durationMinutes !== null && meeting.awardsStudentHours;
}

export interface StudentHoursRow {
  student: Student;
  enrollment: StudentEnrollment;
  activityMinutes: number;
  activityPresentCount: number;
  activityAbsentCount: number;
  meetingMinutes: number;
  meetingPresentCount: number;
  meetingAbsentCount: number;
}

export interface StudentHoursTotals {
  activityMinutes: number;
  activityPresentCount: number;
  activityAbsentCount: number;
  meetingMinutes: number;
  meetingPresentCount: number;
  meetingAbsentCount: number;
}

export interface StudentHoursReport {
  rows: StudentHoursRow[];
  totals: StudentHoursTotals;
}

/**
 * Student-wise activity report.
 *
 * `activityMinutes` comes only from Present session attendance. Meeting
 * minutes are a separate column and a separate total. No combined volunteer
 * figure is produced anywhere.
 */
export function buildStudentHoursReport(source: ReportSource): StudentHoursReport {
  const roster = buildReportRoster(source);
  const rowByStudent = new Map<string, StudentHoursRow>(
    roster.map(({ student, enrollment }) => [
      student.id,
      {
        student,
        enrollment,
        activityMinutes: 0,
        activityPresentCount: 0,
        activityAbsentCount: 0,
        meetingMinutes: 0,
        meetingPresentCount: 0,
        meetingAbsentCount: 0,
      },
    ]),
  );

  const activities = activityMap(source);
  const sessions = sessionMap(source);

  for (const attendance of source.attendance) {
    const row = rowByStudent.get(attendance.studentId);
    if (!row) continue;
    const session = sessions.get(attendance.sessionId);
    if (!session) continue;
    if (!inDateRange(session.date, source.filters)) continue;
    const activity = activities.get(session.activityId);
    if (!activity) continue;
    if (!matchesActivityFilters(activity, source.filters)) continue;

    if (attendance.status === 'present') {
      row.activityMinutes += Math.max(0, Math.round(session.minutes));
      row.activityPresentCount += 1;
    } else {
      row.activityAbsentCount += 1;
    }
  }

  for (const attendance of source.meetingAttendance) {
    const row = rowByStudent.get(attendance.studentId);
    if (!row) continue;
    const meeting = source.meetings.find(
      (item) =>
        item.id === attendance.meetingId &&
        item.academicYearId === source.academicYearId,
    );
    if (!meeting) continue;
    if (!inDateRange(meeting.date, source.filters)) continue;
    if (!meetingMatchesActivityFilters(meeting, activities, source.filters)) {
      continue;
    }

    if (attendance.status === 'present') {
      row.meetingPresentCount += 1;
      if (meetingAwardsStudentMinutes(meeting)) {
        row.meetingMinutes += Math.max(0, Math.round(meeting.durationMinutes ?? 0));
      }
    } else {
      row.meetingAbsentCount += 1;
    }
  }

  const rows = roster
    .map(({ student }) => rowByStudent.get(student.id)!)
    .filter(
      (row) =>
        !source.filters.studentId || row.student.id === source.filters.studentId,
    );

  const totals: StudentHoursTotals = {
    activityMinutes: 0,
    activityPresentCount: 0,
    activityAbsentCount: 0,
    meetingMinutes: 0,
    meetingPresentCount: 0,
    meetingAbsentCount: 0,
  };
  for (const row of rows) {
    totals.activityMinutes += row.activityMinutes;
    totals.activityPresentCount += row.activityPresentCount;
    totals.activityAbsentCount += row.activityAbsentCount;
    totals.meetingMinutes += row.meetingMinutes;
    totals.meetingPresentCount += row.meetingPresentCount;
    totals.meetingAbsentCount += row.meetingAbsentCount;
  }

  return { rows, totals };
}

export interface AttendanceReportEntry {
  student: Student;
  enrollment: StudentEnrollment;
  status: AttendanceReportStatus;
}

export interface SessionAttendanceReportRow {
  session: ActivitySession;
  activity: Activity;
  mainActivity: Activity | null;
  activityType: ActivityType;
  entries: AttendanceReportEntry[];
  counts: AttendanceCounts;
}

export interface SessionAttendanceReport {
  rows: SessionAttendanceReportRow[];
  totals: AttendanceCounts;
}

function emptyCounts(): AttendanceCounts {
  return { present: 0, absent: 0, unmarked: 0 };
}

function addCounts(target: AttendanceCounts, value: AttendanceCounts): void {
  target.present += value.present;
  target.absent += value.absent;
  target.unmarked += value.unmarked;
}

/**
 * Activity/session attendance report. Every recorded session can carry
 * attendance; legacy subactivity sessions and root activity sessions alike.
 */
export function buildSessionAttendanceReport(
  source: ReportSource,
): SessionAttendanceReport {
  const roster = buildReportRoster(source);
  const activities = activityMap(source);
  const attendanceBySession = new Map<string, Map<string, AttendanceStatus>>();
  for (const attendance of source.attendance) {
    const rows =
      attendanceBySession.get(attendance.sessionId) ??
      new Map<string, AttendanceStatus>();
    rows.set(attendance.studentId, attendance.status);
    attendanceBySession.set(attendance.sessionId, rows);
  }

  const rows: SessionAttendanceReportRow[] = [];
  for (const session of source.sessions) {
    if (!inDateRange(session.date, source.filters)) continue;
    const activity = activities.get(session.activityId);
    if (!activity) continue;
    if (!matchesActivityFilters(activity, source.filters)) continue;

    const statuses = attendanceBySession.get(session.id);
    const entries: AttendanceReportEntry[] = roster.map(
      ({ student, enrollment }) => ({
        student,
        enrollment,
        status: statuses?.get(student.id) ?? 'unmarked',
      }),
    );
    const counts = countAttendance(
      entries.map((entry) => entry.student.id),
      entries
        .filter(
          (entry): entry is AttendanceReportEntry & { status: AttendanceStatus } =>
            entry.status !== 'unmarked',
        )
        .map((entry) => ({ studentId: entry.student.id, status: entry.status })),
    );

    rows.push({
      session,
      activity,
      mainActivity: activity.parentActivityId
        ? activities.get(activity.parentActivityId) ?? activity
        : activity,
      activityType: activity.activityType,
      entries,
      counts,
    });
  }

  rows.sort((left, right) => {
    if (left.session.date !== right.session.date) {
      return left.session.date.localeCompare(right.session.date);
    }
    return left.activity.sortOrder - right.activity.sortOrder;
  });

  const totals = emptyCounts();
  for (const row of rows) addCounts(totals, row.counts);
  return { rows, totals };
}

export interface MeetingAttendanceReportRow {
  meeting: Meeting;
  linkedActivity: Activity | null;
  mainActivity: Activity | null;
  entries: AttendanceReportEntry[];
  counts: AttendanceCounts;
}

export interface MeetingAttendanceReport {
  rows: MeetingAttendanceReportRow[];
  totals: AttendanceCounts;
}

/**
 * Meeting attendance report. Meeting rows are never mixed with activity
 * sessions, and the award/plan flags are exposed for the on-screen report.
 */
export function buildMeetingAttendanceReport(
  source: ReportSource,
): MeetingAttendanceReport {
  const roster = buildReportRoster(source);
  const activities = activityMap(source);
  const attendanceByMeeting = new Map<string, Map<string, AttendanceStatus>>();
  for (const attendance of source.meetingAttendance) {
    const rows =
      attendanceByMeeting.get(attendance.meetingId) ??
      new Map<string, AttendanceStatus>();
    rows.set(attendance.studentId, attendance.status);
    attendanceByMeeting.set(attendance.meetingId, rows);
  }

  const rows: MeetingAttendanceReportRow[] = [];
  for (const meeting of source.meetings) {
    if (meeting.academicYearId !== source.academicYearId) continue;
    if (!inDateRange(meeting.date, source.filters)) continue;
    if (!meetingMatchesActivityFilters(meeting, activities, source.filters)) {
      continue;
    }

    const statuses = attendanceByMeeting.get(meeting.id);
    const entries: AttendanceReportEntry[] = roster.map(
      ({ student, enrollment }) => ({
        student,
        enrollment,
        status: statuses?.get(student.id) ?? 'unmarked',
      }),
    );
    const counts = countAttendance(
      entries.map((entry) => entry.student.id),
      entries
        .filter(
          (entry): entry is AttendanceReportEntry & { status: AttendanceStatus } =>
            entry.status !== 'unmarked',
        )
        .map((entry) => ({ studentId: entry.student.id, status: entry.status })),
    );

    const linkedActivity = meeting.linkedActivityId
      ? activities.get(meeting.linkedActivityId) ?? null
      : null;
    rows.push({
      meeting,
      linkedActivity,
      mainActivity: linkedActivity?.parentActivityId
        ? activities.get(linkedActivity.parentActivityId) ?? null
        : linkedActivity,
      entries,
      counts,
    });
  }

  rows.sort((left, right) => {
    if (left.meeting.date !== right.meeting.date) {
      return left.meeting.date.localeCompare(right.meeting.date);
    }
    return left.meeting.title.localeCompare(right.meeting.title);
  });

  const totals = emptyCounts();
  for (const row of rows) addCounts(totals, row.counts);
  return { rows, totals };
}

export interface StudentSessionReportRow {
  session: ActivitySession;
  activity: Activity;
  status: AttendanceReportStatus;
  /** Full session minutes when Present, otherwise zero. */
  creditedMinutes: number;
}

export interface StudentMeetingReportRow {
  meeting: Meeting;
  status: AttendanceReportStatus;
  /** Meeting minutes when Present and eligible for student hours, otherwise zero. */
  creditedMinutes: number;
}

export interface StudentDetailReport {
  student: Student;
  enrollment: StudentEnrollment | null;
  sessions: StudentSessionReportRow[];
  meetings: StudentMeetingReportRow[];
  totals: StudentHoursTotals;
}

/**
 * One student's complete attendance-and-hours report for the source year
 * (accessible from the Students screen). Every session and meeting in the
 * year is listed with this student's mark — Present, Absent or Unmarked —
 * so a blank month is visible instead of silently missing. Activity and
 * meeting minutes stay separate totals; no combined figure is produced.
 * Returns null when the student does not exist.
 */
export function buildStudentReport(
  source: ReportSource,
  studentId: string,
): StudentDetailReport | null {
  const student = source.students.find((item) => item.id === studentId) ?? null;
  if (!student) return null;
  const enrollment =
    source.enrollments.find(
      (item) =>
        item.studentId === student.id &&
        item.academicYearId === source.academicYearId,
    ) ?? null;

  const activities = activityMap(source);
  const sessionStatus = new Map<string, AttendanceStatus>();
  for (const attendance of source.attendance) {
    if (attendance.studentId === student.id) {
      sessionStatus.set(attendance.sessionId, attendance.status);
    }
  }
  const meetingStatus = new Map<string, AttendanceStatus>();
  for (const attendance of source.meetingAttendance) {
    if (attendance.studentId === student.id) {
      meetingStatus.set(attendance.meetingId, attendance.status);
    }
  }

  const totals: StudentHoursTotals = {
    activityMinutes: 0,
    activityPresentCount: 0,
    activityAbsentCount: 0,
    meetingMinutes: 0,
    meetingPresentCount: 0,
    meetingAbsentCount: 0,
  };

  const sessions: StudentSessionReportRow[] = [];
  for (const session of source.sessions) {
    const activity = activities.get(session.activityId);
    if (!activity) continue;
    const status = sessionStatus.get(session.id) ?? 'unmarked';
    const creditedMinutes =
      status === 'present' ? Math.max(0, Math.round(session.minutes)) : 0;
    sessions.push({ session, activity, status, creditedMinutes });
    if (status === 'present') {
      totals.activityMinutes += creditedMinutes;
      totals.activityPresentCount += 1;
    } else if (status === 'absent') {
      totals.activityAbsentCount += 1;
    }
  }
  sessions.sort((left, right) => {
    if (left.session.date !== right.session.date) {
      return left.session.date.localeCompare(right.session.date);
    }
    if (left.activity.sortOrder !== right.activity.sortOrder) {
      return left.activity.sortOrder - right.activity.sortOrder;
    }
    return left.session.createdAt.localeCompare(right.session.createdAt);
  });

  const meetings: StudentMeetingReportRow[] = [];
  for (const meeting of source.meetings) {
    if (meeting.academicYearId !== source.academicYearId) continue;
    const status = meetingStatus.get(meeting.id) ?? 'unmarked';
    const creditedMinutes =
      status === 'present' && meetingAwardsStudentMinutes(meeting)
        ? Math.max(0, Math.round(meeting.durationMinutes ?? 0))
        : 0;
    meetings.push({ meeting, status, creditedMinutes });
    if (status === 'present') {
      totals.meetingMinutes += creditedMinutes;
      totals.meetingPresentCount += 1;
    } else if (status === 'absent') {
      totals.meetingAbsentCount += 1;
    }
  }
  meetings.sort((left, right) => {
    if (left.meeting.date !== right.meeting.date) {
      return left.meeting.date.localeCompare(right.meeting.date);
    }
    return left.meeting.title.localeCompare(right.meeting.title);
  });

  return { student, enrollment, sessions, meetings, totals };
}

export interface AppliedReportFilter {
  key:
    | 'year'
    | 'from'
    | 'to'
    | 'activityType'
    | 'mainActivity'
    | 'student'
    | 'stream';
  label: string;
  /** Raw value; the page formats dates for display. */
  value: string;
}

/**
 * Describe the applied filters so a printed or shared report cannot be
 * mistaken for an unfiltered one.
 */
export function describeReportFilters(input: {
  yearLabel: string;
  filters: ReportFilters;
  mainActivityName: string | null;
  studentName: string | null;
}): AppliedReportFilter[] {
  const result: AppliedReportFilter[] = [
    { key: 'year', label: 'Academic year', value: input.yearLabel },
  ];
  if (input.filters.fromDate) {
    result.push({
      key: 'from',
      label: 'From date',
      value: input.filters.fromDate,
    });
  }
  if (input.filters.toDate) {
    result.push({ key: 'to', label: 'To date', value: input.filters.toDate });
  }
  if (input.filters.activityType) {
    result.push({
      key: 'activityType',
      label: 'Activity type',
      value: ACTIVITY_TYPE_LABELS[input.filters.activityType],
    });
  }
  if (input.filters.mainActivityId && input.mainActivityName) {
    result.push({
      key: 'mainActivity',
      label: 'Main event',
      value: input.mainActivityName,
    });
  }
  if (input.filters.studentId && input.studentName) {
    result.push({
      key: 'student',
      label: 'Student',
      value: input.studentName,
    });
  }
  if (input.filters.stream) {
    result.push({
      key: 'stream',
      label: 'Stream',
      value: input.filters.stream,
    });
  }
  return result;
}
