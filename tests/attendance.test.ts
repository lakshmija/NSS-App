import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type NssDatabase } from '../src/data/db';
import { createActionPlanRepository } from '../src/data/action-plan-repository';
import { createActivityRepository } from '../src/data/activity-repository';
import { createStudentRepository } from '../src/data/student-repository';
import {
  AttendanceRepositoryError,
  createAttendanceRepository,
} from '../src/data/attendance-repository';
import { countAttendance, type MeetingInput } from '../src/domain/attendance';
import type { StudentInput } from '../src/domain/student';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

function makeDatabase(): NssDatabase {
  const name = `nss-attendance-${crypto.randomUUID()}`;
  databaseNames.push(name);
  const db = createDatabase(name);
  openDatabases.push(db);
  return db;
}

afterEach(async () => {
  for (const db of openDatabases.splice(0)) db.close();
  for (const name of databaseNames.splice(0)) await Dexie.delete(name);
});

function studentInput(overrides: Partial<StudentInput> = {}): StudentInput {
  return {
    enrollmentNumber: overrides.enrollmentNumber ?? 'NSS-001',
    applicationNumber: '',
    name: overrides.name ?? 'Anita Example',
    phone: '',
    dateOfBirth: null,
    gender: '',
    bloodType: '',
    nssEnrollmentDate: null,
  };
}

async function fixture() {
  const db = makeDatabase();
  const plans = createActionPlanRepository(db);
  const activityRepository = createActivityRepository(db);
  const studentRepository = createStudentRepository(db);
  const repository = createAttendanceRepository(db);

  const { year } = await plans.createAcademicYear({
    label: '2026-27',
    startDate: '2026-06-01',
    endDate: '2027-05-31',
    copyFromYearId: null,
  });
  const [plan] = await plans.listActionPlans();
  if (!plan) throw new Error('fixture plan missing');

  const main = await activityRepository.createActivity({
    actionPlanId: plan.id,
    parentActivityId: null,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Community Outreach',
    description: '',
    targetMinutes: null,
  });
  const child = await activityRepository.createActivity({
    actionPlanId: plan.id,
    parentActivityId: main.id,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Village Cleanup',
    description: '',
    targetMinutes: null,
  });
  const childSession = await activityRepository.createSession({
    activityId: child.id,
    date: '2026-09-12',
    minutes: 120,
  });
  const mainSession = await activityRepository.createSession({
    activityId: main.id,
    date: '2026-09-10',
    minutes: 60,
  });

  const { student } = await studentRepository.createStudentWithEnrollment(
    studentInput(),
    {
      academicYearId: year.id,
      batchLabel: 'Plus One',
      grade: '11',
      stream: 'Science',
      status: 'active',
      startDate: null,
      endDate: null,
    },
  );

  return {
    db,
    plans,
    activityRepository,
    studentRepository,
    repository,
    year,
    plan,
    main,
    child,
    childSession,
    mainSession,
    student,
  };
}

function meetingInput(
  academicYearId: string,
  overrides: Partial<MeetingInput> = {},
): MeetingInput {
  return {
    academicYearId,
    date: overrides.date ?? '2026-09-20',
    title: overrides.title ?? 'Monthly NSS meeting',
    description: overrides.description ?? '',
    durationMinutes:
      overrides.durationMinutes === undefined ? null : overrides.durationMinutes,
    linkedActivityId: overrides.linkedActivityId ?? null,
    linkedSessionId: overrides.linkedSessionId ?? null,
    contributesToPlan: overrides.contributesToPlan ?? false,
    awardsStudentHours: overrides.awardsStudentHours ?? false,
  };
}

describe('activity attendance', () => {
  it('records one unique row per student and subactivity session', async () => {
    const { repository, childSession, student } = await fixture();

    const first = await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'present',
    });
    const second = await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'absent',
    });

    expect(second.id).toBe(first.id);
    expect(second.status).toBe('absent');
    const rows = await repository.listActivityAttendance(childSession.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'absent' });
  });

  it('keeps attendance isolated per session for the same student', async () => {
    const {
      activityRepository,
      repository,
      child,
      childSession,
      student,
    } = await fixture();
    const secondSession = await activityRepository.createSession({
      activityId: child.id,
      date: '2026-09-19',
      minutes: 90,
    });

    await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'present',
    });
    await repository.setActivityAttendance({
      sessionId: secondSession.id,
      studentId: student.id,
      status: 'absent',
    });

    const firstRows = await repository.listActivityAttendance(childSession.id);
    const secondRows = await repository.listActivityAttendance(secondSession.id);
    expect(firstRows[0]?.status).toBe('present');
    expect(secondRows[0]?.status).toBe('absent');
  });

  it('never records attendance against a main activity session', async () => {
    const { repository, mainSession, student } = await fixture();
    await expect(
      repository.setActivityAttendance({
        sessionId: mainSession.id,
        studentId: student.id,
        status: 'present',
      }),
    ).rejects.toMatchObject({ code: 'main-activity-attendance' });
    await expect(repository.listActivityAttendance()).resolves.toHaveLength(0);
  });

  it('rejects a student who is not enrolled in the session academic year', async () => {
    const { studentRepository, repository, childSession } = await fixture();
    const outsider = await studentRepository.createStudent(
      studentInput({ enrollmentNumber: 'NSS-999', name: 'Outside Student' }),
    );
    await expect(
      repository.setActivityAttendance({
        sessionId: childSession.id,
        studentId: outsider.id,
        status: 'present',
      }),
    ).rejects.toMatchObject({ code: 'not-enrolled' });
  });

  it('clears one session without touching hours or other sessions', async () => {
    const { repository, activityRepository, child, childSession, student } =
      await fixture();
    const secondSession = await activityRepository.createSession({
      activityId: child.id,
      date: '2026-09-19',
      minutes: 90,
    });
    await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'present',
    });
    await repository.setActivityAttendance({
      sessionId: secondSession.id,
      studentId: student.id,
      status: 'present',
    });

    await repository.clearSessionAttendance(childSession.id);

    expect(await repository.listActivityAttendance(childSession.id)).toHaveLength(0);
    expect(await repository.listActivityAttendance(secondSession.id)).toHaveLength(1);
    const sessions = await activityRepository.listSessions(child.id);
    expect(sessions.map((session) => session.minutes)).toEqual([120, 90]);
  });

  it('rejects attendance writes in an archived year', async () => {
    const { plans, repository, childSession, student, year } = await fixture();
    await plans.archiveAcademicYear(year.id);
    await expect(
      repository.setActivityAttendance({
        sessionId: childSession.id,
        studentId: student.id,
        status: 'present',
      }),
    ).rejects.toMatchObject({ code: 'archived-year' });
  });

  it('deletes attendance when its session is deleted', async () => {
    const { repository, activityRepository, childSession, student } =
      await fixture();
    await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'present',
    });

    await activityRepository.deleteSession(childSession.id);

    expect(await repository.listActivityAttendance()).toHaveLength(0);
  });
});

describe('regular meetings', () => {
  it('stores meetings separately and only contributes when explicitly eligible', async () => {
    const { repository, child, childSession, student, year } = await fixture();

    const meeting = await repository.createMeeting(
      meetingInput(year.id, {
        durationMinutes: 60,
        linkedActivityId: child.id,
        linkedSessionId: childSession.id,
        contributesToPlan: true,
        awardsStudentHours: true,
      }),
    );

    expect(meeting).toMatchObject({
      linkedActivityId: child.id,
      durationMinutes: 60,
      contributesToPlan: true,
      awardsStudentHours: true,
    });

    await repository.setMeetingAttendance({
      meetingId: meeting.id,
      studentId: student.id,
      status: 'present',
    });
    await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'absent',
    });

    const meetingRows = await repository.listMeetingAttendance(meeting.id);
    const activityRows = await repository.listActivityAttendance(childSession.id);
    expect(meetingRows).toHaveLength(1);
    expect(activityRows).toHaveLength(1);
    expect(meetingRows[0]?.status).toBe('present');
    expect(activityRows[0]?.status).toBe('absent');
  });

  it('rejects plan contribution without a linked timed activity and student hours without duration', async () => {
    const { repository, year } = await fixture();
    await expect(
      repository.createMeeting(
        meetingInput(year.id, { contributesToPlan: true, durationMinutes: 60 }),
      ),
    ).rejects.toMatchObject({ code: 'invalid-input' });
    await expect(
      repository.createMeeting(
        meetingInput(year.id, { awardsStudentHours: true }),
      ),
    ).rejects.toMatchObject({ code: 'invalid-input' });
    await expect(repository.listMeetings()).resolves.toHaveLength(0);
  });

  it('rejects a linked session from another activity', async () => {
    const { repository, child, mainSession, year } = await fixture();
    await expect(
      repository.createMeeting(
        meetingInput(year.id, {
          durationMinutes: 60,
          linkedActivityId: child.id,
          linkedSessionId: mainSession.id,
        }),
      ),
    ).rejects.toMatchObject({ code: 'invalid-link' });
  });

  it('deletes a meeting and its own attendance without touching activity attendance', async () => {
    const { repository, childSession, student, year } = await fixture();
    const meeting = await repository.createMeeting(meetingInput(year.id));
    await repository.setMeetingAttendance({
      meetingId: meeting.id,
      studentId: student.id,
      status: 'present',
    });
    await repository.setActivityAttendance({
      sessionId: childSession.id,
      studentId: student.id,
      status: 'present',
    });

    await repository.deleteMeeting(meeting.id);

    expect(await repository.listMeetings()).toHaveLength(0);
    expect(await repository.listMeetingAttendance()).toHaveLength(0);
    expect(await repository.listActivityAttendance(childSession.id)).toHaveLength(1);
  });

  it('rejects meeting attendance in an archived year', async () => {
    const { plans, repository, student, year } = await fixture();
    const meeting = await repository.createMeeting(meetingInput(year.id));
    await plans.archiveAcademicYear(year.id);
    await expect(
      repository.setMeetingAttendance({
        meetingId: meeting.id,
        studentId: student.id,
        status: 'present',
      }),
    ).rejects.toMatchObject({ code: 'archived-year' });
  });
});

describe('attendance counts', () => {
  it('treats missing rows as unmarked', () => {
    const counts = countAttendance(
      ['a', 'b', 'c'],
      [
        { studentId: 'a', status: 'present' },
        { studentId: 'b', status: 'absent' },
      ],
    );
    expect(counts).toEqual({ present: 1, absent: 1, unmarked: 1 });
  });

  it('keeps repository errors typed', () => {
    const error = new AttendanceRepositoryError('not-found', 'Missing');
    expect(error.name).toBe('AttendanceRepositoryError');
    expect(error.code).toBe('not-found');
  });
});
