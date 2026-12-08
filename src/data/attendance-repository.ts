/**
 * Attendance repository for subactivity sessions and regular meetings.
 *
 * Invariants enforced here even when the UI is bypassed:
 * - activity attendance only exists for subactivity sessions, never a main
 *   activity;
 * - attendance is unique per (session, student) and (meeting, student);
 * - the student must have an enrolment in the owning academic year;
 * - archived years are read-only;
 * - meeting links and plan/student-hour flags are explicit and validated;
 * - deleting a meeting removes its own attendance, and never touches activity
 *   attendance.
 */
import type { NssDatabase } from './db';
import {
  academicYearSchema,
  actionPlanSchema,
  activityAttendanceInputSchema,
  activityAttendanceSchema,
  activitySchema,
  activitySessionSchema,
  meetingAttendanceInputSchema,
  meetingAttendanceSchema,
  meetingInputSchema,
  meetingSchema,
} from './schemas';
import type { Activity } from '../domain/activity';
import type {
  ActivityAttendance,
  AttendanceStatus,
  Meeting,
  MeetingAttendance,
  MeetingInput,
} from '../domain/attendance';

export type AttendanceErrorCode =
  | 'not-found'
  | 'invalid-input'
  | 'archived-year'
  | 'main-activity-attendance'
  | 'not-enrolled'
  | 'invalid-link'
  | 'activity-archived';

export class AttendanceRepositoryError extends Error {
  constructor(
    readonly code: AttendanceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AttendanceRepositoryError';
  }
}

export interface AttendanceRepository {
  listActivityAttendance(sessionId?: string): Promise<ActivityAttendance[]>;
  setActivityAttendance(input: {
    sessionId: string;
    studentId: string;
    status: AttendanceStatus;
  }): Promise<ActivityAttendance>;
  clearActivityAttendance(sessionId: string, studentId: string): Promise<void>;
  clearSessionAttendance(sessionId: string): Promise<void>;
  listMeetings(academicYearId?: string): Promise<Meeting[]>;
  getMeeting(id: string): Promise<Meeting>;
  createMeeting(input: MeetingInput): Promise<Meeting>;
  updateMeeting(id: string, input: MeetingInput): Promise<Meeting>;
  deleteMeeting(id: string): Promise<void>;
  listMeetingAttendance(meetingId?: string): Promise<MeetingAttendance[]>;
  setMeetingAttendance(input: {
    meetingId: string;
    studentId: string;
    status: AttendanceStatus;
  }): Promise<MeetingAttendance>;
  clearMeetingAttendance(meetingId: string, studentId: string): Promise<void>;
}

export interface AttendanceRepositoryOptions {
  now?: () => string;
  newId?: () => string;
}

function invalidStoredData(): AttendanceRepositoryError {
  return new AttendanceRepositoryError(
    'invalid-input',
    'Stored attendance data is unreadable. Nothing was changed.',
  );
}

export function createAttendanceRepository(
  db: NssDatabase,
  options: AttendanceRepositoryOptions = {},
): AttendanceRepository {
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => crypto.randomUUID());

  async function readSession(sessionId: string) {
    const raw: unknown = await db.activitySessions.get(sessionId);
    if (raw === undefined) {
      throw new AttendanceRepositoryError(
        'not-found',
        'That session no longer exists.',
      );
    }
    const parsed = activitySessionSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readActivity(id: string): Promise<Activity> {
    const raw: unknown = await db.activities.get(id);
    if (raw === undefined) {
      throw new AttendanceRepositoryError(
        'not-found',
        'That activity no longer exists.',
      );
    }
    const parsed = activitySchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readEditableYear(yearId: string) {
    const raw: unknown = await db.academicYears.get(yearId);
    if (raw === undefined) {
      throw new AttendanceRepositoryError(
        'not-found',
        'That academic year no longer exists.',
      );
    }
    const parsed = academicYearSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    if (parsed.data.status !== 'active') {
      throw new AttendanceRepositoryError(
        'archived-year',
        'Archived academic years are read-only. Reopen the year for correction first.',
      );
    }
    return parsed.data;
  }

  async function yearIdForPlan(planId: string): Promise<string> {
    const raw: unknown = await db.actionPlans.get(planId);
    if (raw === undefined) {
      throw new AttendanceRepositoryError(
        'not-found',
        'That action plan no longer exists.',
      );
    }
    const parsed = actionPlanSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data.academicYearId;
  }

  async function assertEnrolled(
    studentId: string,
    yearId: string,
  ): Promise<void> {
    const student = await db.students.get(studentId);
    if (student === undefined) {
      throw new AttendanceRepositoryError(
        'not-found',
        'That student no longer exists.',
      );
    }
    const enrollment = await db.studentEnrollments
      .where('[studentId+academicYearId]')
      .equals([studentId, yearId])
      .first();
    if (enrollment === undefined) {
      throw new AttendanceRepositoryError(
        'not-enrolled',
        'That student is not enrolled in this academic year.',
      );
    }
  }

  async function assertSessionAttendanceAllowed(sessionId: string) {
    const session = await readSession(sessionId);
    const activity = await readActivity(session.activityId);
    if (activity.parentActivityId === null) {
      throw new AttendanceRepositoryError(
        'main-activity-attendance',
        'Attendance is recorded only for subactivity sessions, never for a main activity.',
      );
    }
    if (activity.status === 'archived') {
      throw new AttendanceRepositoryError(
        'activity-archived',
        'Archived activities are read-only history and cannot receive attendance.',
      );
    }
    const yearId = await yearIdForPlan(activity.actionPlanId);
    await readEditableYear(yearId);
    return { session, activity, yearId };
  }

  async function readMeeting(id: string): Promise<Meeting> {
    const raw: unknown = await db.meetings.get(id);
    if (raw === undefined) {
      throw new AttendanceRepositoryError(
        'not-found',
        'That meeting no longer exists.',
      );
    }
    const parsed = meetingSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function validateMeetingLinks(
    fields: MeetingInput,
  ): Promise<void> {
    if (fields.linkedActivityId !== null) {
      const activity = await readActivity(fields.linkedActivityId);
      const activityYearId = await yearIdForPlan(activity.actionPlanId);
      if (activityYearId !== fields.academicYearId) {
        throw new AttendanceRepositoryError(
          'invalid-link',
          'The linked activity belongs to a different academic year.',
        );
      }
      if (fields.linkedSessionId !== null) {
        const session = await readSession(fields.linkedSessionId);
        if (session.activityId !== activity.id) {
          throw new AttendanceRepositoryError(
            'invalid-link',
            'The linked session does not belong to the linked activity.',
          );
        }
      }
    }
  }

  return {
    async listActivityAttendance(
      sessionId?: string,
    ): Promise<ActivityAttendance[]> {
      const rows: unknown[] = sessionId
        ? await db.activityAttendance.where('sessionId').equals(sessionId).toArray()
        : await db.activityAttendance.toArray();
      return rows.map((row) => {
        const parsed = activityAttendanceSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    async setActivityAttendance(input): Promise<ActivityAttendance> {
      const parsed = activityAttendanceInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new AttendanceRepositoryError(
          'invalid-input',
          'Check the attendance values and try again.',
        );
      }
      const { session, yearId } =
        await assertSessionAttendanceAllowed(parsed.data.sessionId);
      await assertEnrolled(parsed.data.studentId, yearId);

      const timestamp = now();
      const existing = await db.activityAttendance
        .where('[sessionId+studentId]')
        .equals([session.id, parsed.data.studentId])
        .first();
      const row: ActivityAttendance = existing
        ? {
            ...existing,
            status: parsed.data.status,
            updatedAt: timestamp,
          }
        : {
            id: newId(),
            sessionId: session.id,
            studentId: parsed.data.studentId,
            status: parsed.data.status,
            recordedAt: timestamp,
            updatedAt: timestamp,
          };
      await db.transaction('rw', db.activityAttendance, async () => {
        await db.activityAttendance.put(row);
      });
      return row;
    },

    async clearActivityAttendance(
      sessionId: string,
      studentId: string,
    ): Promise<void> {
      const { session } = await assertSessionAttendanceAllowed(sessionId);
      const existing = await db.activityAttendance
        .where('[sessionId+studentId]')
        .equals([session.id, studentId])
        .first();
      if (existing) {
        await db.transaction('rw', db.activityAttendance, async () => {
          await db.activityAttendance.delete(existing.id);
        });
      }
    },

    async clearSessionAttendance(sessionId: string): Promise<void> {
      await assertSessionAttendanceAllowed(sessionId);
      await db.transaction('rw', db.activityAttendance, async () => {
        await db.activityAttendance.where('sessionId').equals(sessionId).delete();
      });
    },

    async listMeetings(academicYearId?: string): Promise<Meeting[]> {
      const rows: unknown[] = academicYearId
        ? await db.meetings.where('academicYearId').equals(academicYearId).toArray()
        : await db.meetings.toArray();
      return rows.map((row) => {
        const parsed = meetingSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    getMeeting(id: string): Promise<Meeting> {
      return readMeeting(id);
    },

    async createMeeting(input: MeetingInput): Promise<Meeting> {
      const parsed = meetingInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new AttendanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ??
            'Check the meeting fields and try again.',
        );
      }
      await readEditableYear(parsed.data.academicYearId);
      await validateMeetingLinks(parsed.data);
      const timestamp = now();
      const meeting: Meeting = {
        ...parsed.data,
        id: newId(),
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await db.transaction('rw', db.meetings, async () => {
        await db.meetings.add(meeting);
      });
      return meeting;
    },

    async updateMeeting(id: string, input: MeetingInput): Promise<Meeting> {
      const existing = await readMeeting(id);
      const parsed = meetingInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new AttendanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ??
            'Check the meeting fields and try again.',
        );
      }
      if (parsed.data.academicYearId !== existing.academicYearId) {
        throw new AttendanceRepositoryError(
          'invalid-input',
          'A meeting cannot be moved to another academic year.',
        );
      }
      await readEditableYear(existing.academicYearId);
      await validateMeetingLinks(parsed.data);
      const updated: Meeting = {
        ...existing,
        ...parsed.data,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: now(),
      };
      await db.transaction('rw', db.meetings, async () => {
        await db.meetings.put(updated);
      });
      return updated;
    },

    async deleteMeeting(id: string): Promise<void> {
      const meeting = await readMeeting(id);
      await readEditableYear(meeting.academicYearId);
      await db.transaction(
        'rw',
        db.meetings,
        db.meetingAttendance,
        async () => {
          await db.meetingAttendance.where('meetingId').equals(id).delete();
          await db.meetings.delete(id);
        },
      );
    },

    async listMeetingAttendance(
      meetingId?: string,
    ): Promise<MeetingAttendance[]> {
      const rows: unknown[] = meetingId
        ? await db.meetingAttendance.where('meetingId').equals(meetingId).toArray()
        : await db.meetingAttendance.toArray();
      return rows.map((row) => {
        const parsed = meetingAttendanceSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    async setMeetingAttendance(input): Promise<MeetingAttendance> {
      const parsed = meetingAttendanceInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new AttendanceRepositoryError(
          'invalid-input',
          'Check the attendance values and try again.',
        );
      }
      const meeting = await readMeeting(parsed.data.meetingId);
      await readEditableYear(meeting.academicYearId);
      await assertEnrolled(parsed.data.studentId, meeting.academicYearId);

      const timestamp = now();
      const existing = await db.meetingAttendance
        .where('[meetingId+studentId]')
        .equals([meeting.id, parsed.data.studentId])
        .first();
      const row: MeetingAttendance = existing
        ? {
            ...existing,
            status: parsed.data.status,
            updatedAt: timestamp,
          }
        : {
            id: newId(),
            meetingId: meeting.id,
            studentId: parsed.data.studentId,
            status: parsed.data.status,
            recordedAt: timestamp,
            updatedAt: timestamp,
          };
      await db.transaction('rw', db.meetingAttendance, async () => {
        await db.meetingAttendance.put(row);
      });
      return row;
    },

    async clearMeetingAttendance(
      meetingId: string,
      studentId: string,
    ): Promise<void> {
      const meeting = await readMeeting(meetingId);
      await readEditableYear(meeting.academicYearId);
      const existing = await db.meetingAttendance
        .where('[meetingId+studentId]')
        .equals([meeting.id, studentId])
        .first();
      if (existing) {
        await db.transaction('rw', db.meetingAttendance, async () => {
          await db.meetingAttendance.delete(existing.id);
        });
      }
    },
  };
}
