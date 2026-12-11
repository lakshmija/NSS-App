import { describe, expect, it } from 'vitest';
import type {
  AcademicYear,
  ActionPlan,
} from '../src/domain/action-plan';
import type { Activity, ActivitySession } from '../src/domain/activity';
import type {
  ActivityAttendance,
  Meeting,
  MeetingAttendance,
} from '../src/domain/attendance';
import {
  buildPlanContributions,
  buildPlanProgress,
} from '../src/domain/plan-progress';
import {
  buildMeetingAttendanceReport,
  buildSessionAttendanceReport,
  buildStudentHoursReport,
  buildStudentReport,
  describeReportFilters,
  emptyReportFilters,
  meetingAwardsStudentMinutes,
  type ReportSource,
} from '../src/domain/student-hours';
import type { Student, StudentEnrollment } from '../src/domain/student';

const year: AcademicYear = {
  id: 'year-1',
  label: '2026-27',
  startDate: '2026-06-01',
  endDate: '2027-05-31',
  status: 'active',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

const plan: ActionPlan = {
  id: 'plan-1',
  academicYearId: year.id,
  copiedFromPlanId: null,
  typeTargets: {
    orientation: 120,
    community_service: 240,
    campus_activities: 180,
  },
  notes: '',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

function activity(
  overrides: Partial<Activity> & Pick<Activity, 'id' | 'activityType' | 'name'>,
): Activity {
  return {
    actionPlanId: plan.id,
    parentActivityId: null,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    description: '',
    status: 'active',
    targetMinutes: null,
    fundingCategory: null,
    sortOrder: 1,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  };
}

const mainBazaar = activity({
  id: 'main-bazaar',
  activityType: 'community_service',
  name: 'Mohabath Bazaar',
  sortOrder: 1,
});
const ticketDistribution = activity({
  id: 'sub-tickets',
  parentActivityId: mainBazaar.id,
  activityType: 'campus_activities',
  name: 'Ticket distribution',
  sortOrder: 1,
});
const fundCollection = activity({
  id: 'sub-collection',
  parentActivityId: mainBazaar.id,
  activityType: 'community_service',
  name: 'Fund collection',
  sortOrder: 2,
});
const induction = activity({
  id: 'main-induction',
  activityType: 'orientation',
  name: 'Induction Programme',
  sortOrder: 2,
});
const activities = [mainBazaar, ticketDistribution, fundCollection, induction];

function session(
  id: string,
  activityId: string,
  date: string,
  minutes: number,
): ActivitySession {
  return {
    id,
    activityId,
    date,
    minutes,
    description: '',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
  };
}

const sessions = [
  session('s-main-bazaar', mainBazaar.id, '2026-09-10', 120),
  session('s-ticket-1', ticketDistribution.id, '2026-09-12', 90),
  session('s-ticket-2', ticketDistribution.id, '2026-09-13', 90),
  session('s-collection', fundCollection.id, '2026-09-12', 60),
  session('s-induction', induction.id, '2026-09-01', 60),
];

const anita: Student = {
  id: 'student-anita',
  enrollmentNumber: 'NSS-001',
  normalizedEnrollmentNumber: 'NSS-001',
  applicationNumber: '',
  name: 'Anita Example',
  phone: '',
  dateOfBirth: null,
  gender: '',
  bloodType: '',
  nssEnrollmentDate: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};
const bala: Student = {
  ...anita,
  id: 'student-bala',
  enrollmentNumber: 'NSS-002',
  normalizedEnrollmentNumber: 'NSS-002',
  name: 'Bala Example',
};
const students = [anita, bala];

function enrollment(
  id: string,
  studentId: string,
  batchLabel: string,
  stream: string,
): StudentEnrollment {
  return {
    id,
    studentId,
    academicYearId: year.id,
    batchLabel,
    grade: batchLabel === 'Plus One' ? '11' : '12',
    stream,
    status: 'active',
    startDate: null,
    endDate: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  };
}

const enrollments = [
  enrollment('enrollment-anita', anita.id, 'Plus One', 'Science'),
  enrollment('enrollment-bala', bala.id, 'Plus Two', 'Commerce'),
];

function attendance(
  id: string,
  sessionId: string,
  studentId: string,
  status: 'present' | 'absent',
): ActivityAttendance {
  return {
    id,
    sessionId,
    studentId,
    status,
    recordedAt: '2026-09-12T00:00:00.000Z',
    updatedAt: '2026-09-12T00:00:00.000Z',
  };
}

const attendanceRows = [
  attendance('a1', 's-ticket-1', anita.id, 'present'),
  attendance('a2', 's-ticket-2', anita.id, 'absent'),
  attendance('a3', 's-collection', anita.id, 'present'),
  attendance('a4', 's-ticket-2', bala.id, 'present'),
  attendance('a5', 's-collection', bala.id, 'absent'),
  // A root-activity session row: sessions are the attendance unit, so the
  // calculator converts this into student credit like any other session.
  attendance('a-main', 's-main-bazaar', anita.id, 'present'),
];

function meeting(
  overrides: Partial<Meeting> & Pick<Meeting, 'id' | 'title' | 'date'>,
): Meeting {
  return {
    academicYearId: year.id,
    description: '',
    durationMinutes: null,
    linkedActivityId: null,
    linkedSessionId: null,
    contributesToPlan: false,
    awardsStudentHours: false,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}

const linkedMeeting = meeting({
  id: 'meeting-linked',
  title: 'Bazaar briefing',
  date: '2026-09-20',
  durationMinutes: 60,
  linkedActivityId: ticketDistribution.id,
  linkedSessionId: 's-ticket-1',
  contributesToPlan: true,
  awardsStudentHours: true,
});
const unlinkedMeeting = meeting({
  id: 'meeting-unlinked',
  title: 'Monthly NSS meeting',
  date: '2026-09-21',
  durationMinutes: 90,
  awardsStudentHours: true,
});
const noAwardMeeting = meeting({
  id: 'meeting-no-award',
  title: 'Orientation briefing',
  date: '2026-09-22',
  durationMinutes: 60,
  linkedActivityId: fundCollection.id,
  contributesToPlan: true,
  awardsStudentHours: false,
});
const meetings = [linkedMeeting, unlinkedMeeting, noAwardMeeting];

function meetingAttendance(
  id: string,
  meetingId: string,
  studentId: string,
  status: 'present' | 'absent',
): MeetingAttendance {
  return {
    id,
    meetingId,
    studentId,
    status,
    recordedAt: '2026-09-20T00:00:00.000Z',
    updatedAt: '2026-09-20T00:00:00.000Z',
  };
}

const meetingAttendanceRows = [
  meetingAttendance('m1', linkedMeeting.id, anita.id, 'present'),
  meetingAttendance('m2', linkedMeeting.id, bala.id, 'absent'),
  meetingAttendance('m3', unlinkedMeeting.id, anita.id, 'present'),
  meetingAttendance('m4', unlinkedMeeting.id, bala.id, 'present'),
  meetingAttendance('m5', noAwardMeeting.id, anita.id, 'present'),
  meetingAttendance('m6', noAwardMeeting.id, bala.id, 'present'),
];

function source(overrides: Partial<ReportSource> = {}): ReportSource {
  return {
    actionPlanId: plan.id,
    academicYearId: year.id,
    activities,
    sessions,
    attendance: attendanceRows,
    meetings,
    meetingAttendance: meetingAttendanceRows,
    students,
    enrollments,
    filters: emptyReportFilters(),
    ...overrides,
  };
}

describe('per-student activity hours', () => {
  it('credits only Present sessions and keeps students separate', () => {
    const report = buildStudentHoursReport(source());

    expect(report.rows).toHaveLength(2);
    const anitaRow = report.rows.find((row) => row.student.id === anita.id);
    const balaRow = report.rows.find((row) => row.student.id === bala.id);

    // Anita: main bazaar 120 + ticket distribution 90 + fund collection 60.
    // Her absent ticket session earns nothing.
    expect(anitaRow).toMatchObject({
      activityMinutes: 270,
      activityPresentCount: 3,
      activityAbsentCount: 1,
    });
    // Bala: ticket distribution session 2 only.
    expect(balaRow).toMatchObject({
      activityMinutes: 90,
      activityPresentCount: 1,
      activityAbsentCount: 1,
    });
    expect(report.totals.activityMinutes).toBe(360);
  });

  it('converts a root-activity session attendance row into student credit', () => {
    const report = buildStudentHoursReport(source());
    const anitaRow = report.rows.find((row) => row.student.id === anita.id);
    // 120 minutes from the root activity session is included (150 + 120).
    expect(anitaRow?.activityMinutes).toBe(270);
  });

  it('keeps one child session independent from another for the same student', () => {
    const report = buildStudentHoursReport(
      source({
        filters: {
          ...emptyReportFilters(),
          studentId: anita.id,
          mainActivityId: mainBazaar.id,
        },
      }),
    );
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]?.activityMinutes).toBe(270);
    expect(report.rows[0]?.activityPresentCount).toBe(3);
    expect(report.rows[0]?.activityAbsentCount).toBe(1);
  });
});

describe('meeting student hours', () => {
  it('requires a duration and the explicit award flag', () => {
    expect(meetingAwardsStudentMinutes(linkedMeeting)).toBe(true);
    expect(meetingAwardsStudentMinutes(unlinkedMeeting)).toBe(true);
    expect(meetingAwardsStudentMinutes(noAwardMeeting)).toBe(false);
    expect(
      meetingAwardsStudentMinutes({ ...linkedMeeting, durationMinutes: null }),
    ).toBe(false);
  });

  it('awards only eligible present meetings and never mixes them with activity hours', () => {
    const report = buildStudentHoursReport(source());
    const anitaRow = report.rows.find((row) => row.student.id === anita.id);
    const balaRow = report.rows.find((row) => row.student.id === bala.id);

    // Anita: linked 60 + unlinked 90; the no-award meeting is presence-only.
    expect(anitaRow).toMatchObject({
      meetingMinutes: 150,
      meetingPresentCount: 3,
      meetingAbsentCount: 0,
    });
    // Bala: linked meeting absent; unlinked 90; no-award 0.
    expect(balaRow).toMatchObject({
      meetingMinutes: 90,
      meetingPresentCount: 2,
      meetingAbsentCount: 1,
    });
    expect(report.totals.meetingMinutes).toBe(240);
    // Activity and meeting totals stay separate; there is no combined field.
    expect(Object.keys(report.totals)).not.toContain('volunteerMinutes');
  });
});

describe('plan totals versus student totals', () => {
  it('adds linked meetings beside activity sessions without deduplicating', () => {
    const contributions = buildPlanContributions(activities, sessions, meetings);
    const progress = buildPlanProgress(plan, [], contributions);

    // Sessions: 120 main + 90 + 90 + 60 + 60 = 180 CS, 180 Campus, 60 Orientation.
    // Linked meetings: 60 Campus (ticket briefing) + 60 CS (fund collection).
    expect(progress.typeSessionCompleted).toEqual({
      orientation: 60,
      community_service: 180,
      campus_activities: 180,
    });
    expect(progress.typeMeetingCompleted).toEqual({
      orientation: 0,
      community_service: 60,
      campus_activities: 60,
    });
    expect(progress.typeCompleted).toEqual({
      orientation: 60,
      community_service: 240,
      campus_activities: 240,
    });
    expect(progress.typeProgress.community_service.completedMinutes).toBe(240);
  });

  it('does not change activity totals when attendance changes', () => {
    const contributions = buildPlanContributions(activities, sessions, meetings);
    const before = buildPlanProgress(plan, [], contributions);
    const changedAttendance = attendanceRows.map((row) => ({
      ...row,
      status: 'absent' as const,
    }));

    // Activity totals are built from sessions only, never attendance rows.
    const report = buildStudentHoursReport(source({ attendance: changedAttendance }));
    const after = buildPlanProgress(plan, [], contributions);

    expect(report.totals.activityMinutes).toBe(0);
    expect(after.typeCompleted).toEqual(before.typeCompleted);
  });

  it('keeps student totals out of the action-plan totals', () => {
    const progress = buildPlanProgress(
      plan,
      [],
      buildPlanContributions(activities, sessions, meetings),
    );
    const report = buildStudentHoursReport(source());
    expect(report.totals.activityMinutes).toBe(360);
    // CS plan total = 240 and Campus = 240 are activity/meeting totals, not
    // student-hour sums. A student total never appears in typeCompleted.
    expect(progress.typeCompleted.community_service).toBe(240);
    expect(progress.typeCompleted.campus_activities).toBe(240);
    expect(progress.typeSessionCompleted.community_service).toBe(180);
  });
});

describe('report filters', () => {
  it('filters student rows by activity type, main event, student and stream', () => {
    const campusForAnita = buildStudentHoursReport(
      source({
        filters: {
          ...emptyReportFilters(),
          activityType: 'campus_activities',
          studentId: anita.id,
        },
      }),
    );
    expect(campusForAnita.rows).toHaveLength(1);
    expect(campusForAnita.rows[0]?.student.id).toBe(anita.id);
    expect(campusForAnita.rows[0]?.activityMinutes).toBe(90);
    // Activity filters restrict meetings to linked meetings of that type.
    expect(campusForAnita.rows[0]?.meetingMinutes).toBe(60);

    const commerce = buildStudentHoursReport(
      source({
        filters: { ...emptyReportFilters(), stream: 'Commerce' },
      }),
    );
    expect(commerce.rows.map((row) => row.student.id)).toEqual([bala.id]);
    expect(commerce.rows[0]?.activityMinutes).toBe(90);

    const mainEvent = buildStudentHoursReport(
      source({
        filters: { ...emptyReportFilters(), mainActivityId: mainBazaar.id },
      }),
    );
    expect(mainEvent.rows.map((row) => row.activityMinutes)).toEqual([270, 90]);
    expect(mainEvent.rows.map((row) => row.meetingMinutes)).toEqual([60, 0]);
  });

  it('applies an inclusive date range to sessions and meetings', () => {
    const report = buildStudentHoursReport(
      source({
        filters: {
          ...emptyReportFilters(),
          fromDate: '2026-09-12',
          toDate: '2026-09-12',
        },
      }),
    );
    expect(report.rows.map((row) => row.activityMinutes)).toEqual([150, 0]);
    expect(report.totals.meetingMinutes).toBe(0);
  });

  it('states the applied filters for a report', () => {
    const filters = {
      fromDate: '2026-09-01',
      toDate: '2026-09-30',
      activityType: 'campus_activities' as const,
      mainActivityId: mainBazaar.id,
      studentId: anita.id,
      stream: 'Science',
    };
    const applied = describeReportFilters({
      yearLabel: year.label,
      filters,
      mainActivityName: mainBazaar.name,
      studentName: anita.name,
    });
    expect(applied.map((filter) => filter.key)).toEqual([
      'year',
      'from',
      'to',
      'activityType',
      'mainActivity',
      'student',
      'stream',
    ]);
    expect(applied[0]).toEqual({
      key: 'year',
      label: 'Academic year',
      value: '2026-27',
    });
    expect(applied.find((filter) => filter.key === 'activityType')?.value).toBe(
      'Campus Activities',
    );
  });
});

describe('one student report', () => {
  it('lists every session with the student mark and credited hours', () => {
    const report = buildStudentReport(source(), anita.id);
    expect(report).not.toBeNull();
    expect(report!.sessions).toHaveLength(5);
    // Chronological, including the session she never marked.
    expect(report!.sessions.map((row) => row.session.id)).toEqual([
      's-induction',
      's-main-bazaar',
      's-ticket-1',
      's-collection',
      's-ticket-2',
    ]);
    const ticketOne = report!.sessions.find((row) => row.session.id === 's-ticket-1');
    expect(ticketOne).toMatchObject({ status: 'present', creditedMinutes: 90 });
    const ticketTwo = report!.sessions.find((row) => row.session.id === 's-ticket-2');
    expect(ticketTwo).toMatchObject({ status: 'absent', creditedMinutes: 0 });
    const induction = report!.sessions.find((row) => row.session.id === 's-induction');
    expect(induction).toMatchObject({ status: 'unmarked', creditedMinutes: 0 });
    expect(report!.totals).toMatchObject({
      activityMinutes: 270,
      activityPresentCount: 3,
      activityAbsentCount: 1,
    });
  });

  it('keeps meeting credit separate and matches the student-hours totals', () => {
    const report = buildStudentReport(source(), anita.id)!;
    expect(report.meetings).toHaveLength(3);
    expect(report.totals).toMatchObject({
      meetingMinutes: 150,
      meetingPresentCount: 3,
      meetingAbsentCount: 0,
    });
    const all = buildStudentHoursReport(source());
    const anitaRow = all.rows.find((row) => row.student.id === anita.id);
    expect(report.totals.activityMinutes).toBe(anitaRow?.activityMinutes);
    expect(report.totals.meetingMinutes).toBe(anitaRow?.meetingMinutes);
  });

  it('returns null for an unknown student', () => {
    expect(buildStudentReport(source(), 'missing')).toBeNull();
  });
});

describe('attendance registers', () => {
  it('reports every session with per-session counts', () => {
    const report = buildSessionAttendanceReport(source());
    expect(report.rows).toHaveLength(5);
    expect(report.rows.map((row) => row.session.id)).toEqual([
      's-induction',
      's-main-bazaar',
      's-ticket-1',
      's-collection',
      's-ticket-2',
    ]);
    const ticketOne = report.rows.find((row) => row.session.id === 's-ticket-1');
    expect(ticketOne?.counts).toEqual({
      present: 1,
      absent: 0,
      unmarked: 1,
    });
    expect(ticketOne?.activity.id).toBe(ticketDistribution.id);
    expect(ticketOne?.mainActivity?.id).toBe(mainBazaar.id);
    expect(report.totals).toEqual({ present: 4, absent: 2, unmarked: 4 });
    // Root activity sessions appear too; their main activity is themselves.
    const mainRow = report.rows.find((row) => row.session.id === 's-main-bazaar');
    expect(mainRow?.mainActivity?.id).toBe(mainBazaar.id);
    expect(mainRow?.counts).toEqual({ present: 1, absent: 0, unmarked: 1 });
  });

  it('reports meetings separately with their award flags visible', () => {
    const report = buildMeetingAttendanceReport(source());
    expect(report.rows).toHaveLength(3);
    expect(report.rows.map((row) => row.meeting.id)).toEqual([
      'meeting-linked',
      'meeting-unlinked',
      'meeting-no-award',
    ]);
    expect(report.rows[0]?.linkedActivity?.id).toBe(ticketDistribution.id);
    expect(report.rows[1]?.linkedActivity).toBeNull();
    expect(report.totals).toEqual({ present: 5, absent: 1, unmarked: 0 });
  });
});
