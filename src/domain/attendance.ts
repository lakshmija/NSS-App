/**
 * Attendance, regular meetings and meeting attendance.
 *
 * Activity attendance exists only for subactivity sessions. A main activity
 * never carries attendance, and meeting attendance is a separate record so
 * reports can always distinguish regular NSS meetings from action-plan
 * activities. This module is pure: no DOM, Lit, Dexie or browser imports.
 */

export const ATTENDANCE_STATUSES = ['present', 'absent'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: 'Present',
  absent: 'Absent',
};

export interface ActivityAttendance {
  id: string;
  /** Must belong to a subactivity session, never a main activity session. */
  sessionId: string;
  studentId: string;
  status: AttendanceStatus;
  recordedAt: string;
  updatedAt: string;
}

export interface Meeting {
  id: string;
  academicYearId: string;
  /** Date-only value. */
  date: string;
  title: string;
  description: string;
  /** Optional; required before any plan or student-hour contribution. */
  durationMinutes: number | null;
  linkedActivityId: string | null;
  linkedSessionId: string | null;
  /** Only possible when linked and a duration exists. */
  contributesToPlan: boolean;
  /** Only possible when a duration exists. */
  awardsStudentHours: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingInput {
  academicYearId: string;
  date: string;
  title: string;
  description: string;
  durationMinutes: number | null;
  linkedActivityId: string | null;
  linkedSessionId: string | null;
  contributesToPlan: boolean;
  awardsStudentHours: boolean;
}

export interface MeetingAttendance {
  id: string;
  meetingId: string;
  studentId: string;
  status: AttendanceStatus;
  recordedAt: string;
  updatedAt: string;
}

export interface AttendanceCounts {
  present: number;
  absent: number;
  unmarked: number;
}

/** Count a roster against the saved attendance rows, treating gaps as unmarked. */
export function countAttendance(
  studentIds: readonly string[],
  rows: readonly { studentId: string; status: AttendanceStatus }[],
): AttendanceCounts {
  const byStudent = new Map(rows.map((row) => [row.studentId, row.status]));
  let present = 0;
  let absent = 0;
  let unmarked = 0;
  for (const studentId of studentIds) {
    const status = byStudent.get(studentId);
    if (status === 'present') present += 1;
    else if (status === 'absent') absent += 1;
    else unmarked += 1;
  }
  return { present, absent, unmarked };
}

/** A meeting can contribute to plan hours only when linked and timed. */
export function canContributeToPlan(input: {
  linkedActivityId: string | null;
  durationMinutes: number | null;
}): boolean {
  return input.linkedActivityId !== null && input.durationMinutes !== null;
}

/** Student meeting hours require an explicit duration and award flag. */
export function awardsMeetingStudentHours(meeting: Meeting): boolean {
  return meeting.durationMinutes !== null && meeting.awardsStudentHours;
}

export function compareMeetings(left: Meeting, right: Meeting): number {
  if (left.date !== right.date) return right.date.localeCompare(left.date);
  return left.title.localeCompare(right.title);
}
