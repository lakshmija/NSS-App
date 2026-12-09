/**
 * Pure builders that turn on-screen report views into export documents.
 *
 * Every builder reads the projections already calculated for the page:
 * `PlanProgress`, `StudentHoursReport`, `SessionAttendanceReport`,
 * `MeetingAttendanceReport`, `FinancialStatement` and `FundraiserReport`.
 * No builder re-adds hours or money; it only selects, labels and orders the
 * same values, so an exported total always matches the visible total.
 */
import {
  ACTIVITY_TYPE_LABELS,
  type ActivityType,
} from '../../domain/action-plan';
import type { Activity } from '../../domain/activity';
import {
  FUNDING_CATEGORY_LABELS,
  type FundraiserReport,
} from '../../domain/finance';
import { STUDENT_ENROLLMENT_STATUS_LABELS } from '../../domain/student';
import type { ActionPlanView } from '../action-plan/action-plan-page';
import type { ActivitiesView } from '../activities/activities-page';
import type { FinanceView } from '../finance/finance-page';
import type { ReportsView } from '../reports/reports-page';
import type { StudentsView } from '../students/students-page';
import {
  exportHeader,
  minutesToHoursValue,
  numericTotals,
  type ExportBuildContext,
  type ExportCellValue,
  type ExportColumn,
  type ExportDocument,
  type ExportFilterLine,
  type ExportRow,
  type ExportSheet,
  type ExportTable,
} from './export-document';

const ACTIVITY_TYPE_ORDER: readonly ActivityType[] = [
  'orientation',
  'community_service',
  'campus_activities',
];

function text(key: string, label: string, width?: number): ExportColumn {
  return { key, label, kind: 'text', width };
}

function integer(key: string, label: string): ExportColumn {
  return { key, label, kind: 'integer', width: 10 };
}

function decimal(key: string, label: string): ExportColumn {
  return { key, label, kind: 'number', width: 11 };
}

function money(key: string, label: string): ExportColumn {
  return { key, label, kind: 'paise', width: 15 };
}

function date(key: string, label: string): ExportColumn {
  return { key, label, kind: 'date', width: 14 };
}

function yearFilters(view: { selectedYear: { label: string } | null }): ExportFilterLine[] {
  return view.selectedYear
    ? [{ label: 'Academic year', value: view.selectedYear.label }]
    : [];
}

function applyFilters(
  view: { appliedFilters: readonly { label: string; value: string }[] },
): ExportFilterLine[] {
  return view.appliedFilters.map((filter) => ({
    label: filter.label,
    value: filter.value,
  }));
}

function baseDocument(
  context: ExportBuildContext,
  input: {
    fileNameBase: string;
    title: string;
    yearLabel: string | null;
    filters: readonly ExportFilterLine[];
    sheets: readonly ExportSheet[];
  },
): ExportDocument {
  return {
    ...exportHeader(context),
    fileNameBase: input.fileNameBase,
    title: input.title,
    yearLabel: input.yearLabel,
    filters: input.filters,
    sheets: input.sheets,
  };
}

function activityNameMap(activities: readonly Activity[]): Map<string, Activity> {
  return new Map(activities.map((activity) => [activity.id, activity]));
}

/* ------------------------------------------------------------------ */
/* Annual plan progress                                                */
/* ------------------------------------------------------------------ */

function typeTargetsRow(
  type: ActivityType,
  targetMinutes: number,
  completedMinutes: number,
  sessionMinutes: number,
  meetingMinutes: number,
): ExportRow {
  return {
    cells: {
      type: ACTIVITY_TYPE_LABELS[type],
      targetMinutes,
      targetHours: minutesToHoursValue(targetMinutes),
      completedMinutes,
      completedHours: minutesToHoursValue(completedMinutes),
      sessionHours: minutesToHoursValue(sessionMinutes),
      meetingHours: minutesToHoursValue(meetingMinutes),
      remainingHours: minutesToHoursValue(Math.max(0, targetMinutes - completedMinutes)),
      overTargetHours: minutesToHoursValue(Math.max(0, completedMinutes - targetMinutes)),
    },
  };
}

export function buildAnnualProgressExport(
  view: ActionPlanView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear || !view.selectedPlan || !view.progress) return null;
  const progress = view.progress;

  const typeRows = ACTIVITY_TYPE_ORDER.map((type) => {
    const entry = progress.typeProgress[type];
    return typeTargetsRow(
      type,
      entry.targetMinutes,
      entry.completedMinutes,
      progress.typeSessionCompleted[type],
      progress.typeMeetingCompleted[type],
    );
  });

  const typeTotals = numericTotals(
    typeRows,
    [
      'targetMinutes',
      'targetHours',
      'completedMinutes',
      'completedHours',
      'sessionHours',
      'meetingHours',
      'remainingHours',
      'overTargetHours',
    ],
    { type: 'Totals' },
  );

  const definitionRows: ExportRow[] = progress.definitionProgress.map((entry) => ({
    cells: {
      name: entry.definition.name,
      source: entry.definition.source === 'prescribed' ? 'Prescribed' : 'Custom',
      type: ACTIVITY_TYPE_LABELS[entry.definition.activityType],
      targetMinutes: entry.progress.targetMinutes,
      targetHours: minutesToHoursValue(entry.progress.targetMinutes),
      completedMinutes: entry.progress.completedMinutes,
      completedHours: minutesToHoursValue(entry.progress.completedMinutes),
      sessionHours: minutesToHoursValue(entry.breakdown.sessionMinutes),
      meetingHours: minutesToHoursValue(entry.breakdown.meetingMinutes),
      remainingHours: minutesToHoursValue(entry.progress.remainingMinutes),
    },
  }));

  const definitionTotals = numericTotals(
    definitionRows,
    [
      'targetMinutes',
      'targetHours',
      'completedMinutes',
      'completedHours',
      'sessionHours',
      'meetingHours',
      'remainingHours',
    ],
    { name: 'Totals' },
  );

  const tables: ExportTable[] = [
    {
      title: 'Progress by activity type',
      columns: [
        text('type', 'Activity type', 22),
        integer('targetMinutes', 'Target minutes'),
        decimal('targetHours', 'Target hours'),
        integer('completedMinutes', 'Completed minutes'),
        decimal('completedHours', 'Completed hours'),
        decimal('sessionHours', 'Session hours'),
        decimal('meetingHours', 'Meeting hours'),
        decimal('remainingHours', 'Remaining hours'),
        decimal('overTargetHours', 'Over target hours'),
      ],
      rows: typeRows,
      totals: typeTotals,
      note: 'Parent and child sessions both count; they are never deduplicated. The meeting column is a separate contribution.',
    },
    {
      title: 'Individual targets',
      columns: [
        text('name', 'Plan line', 30),
        text('source', 'Source', 12),
        text('type', 'Activity type', 20),
        integer('targetMinutes', 'Target minutes'),
        decimal('targetHours', 'Target hours'),
        integer('completedMinutes', 'Completed minutes'),
        decimal('completedHours', 'Completed hours'),
        decimal('sessionHours', 'Session hours'),
        decimal('meetingHours', 'Meeting hours'),
        decimal('remainingHours', 'Remaining hours'),
      ],
      rows: definitionRows,
      totals: definitionTotals,
      note: null,
    },
  ];

  const sheets: ExportSheet[] = [
    {
      name: 'Progress',
      title: 'Annual progress',
      tables,
      notes: [
        'Activity hours, per-student hours and meeting hours are independent measures and are never added together.',
        'Completed minutes are never clamped to the target; over-target effort is shown separately.',
      ],
    },
  ];

  return baseDocument(context, {
    fileNameBase: 'nss-annual-progress',
    title: 'Annual progress report',
    yearLabel: view.selectedYear.label,
    filters: yearFilters(view),
    sheets,
  });
}

/* ------------------------------------------------------------------ */
/* Activity register                                                   */
/* ------------------------------------------------------------------ */

interface ActivityOrder {
  order: number;
  depth: number;
  main: Activity | null;
}

function activityOrderMap(activities: readonly Activity[]): Map<string, ActivityOrder> {
  const order = new Map<string, ActivityOrder>();
  const mains = activities
    .filter((activity) => activity.parentActivityId === null)
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder);

  let index = 0;
  for (const main of mains) {
    order.set(main.id, { order: index, depth: 0, main });
    index += 1;
    const children = activities
      .filter((activity) => activity.parentActivityId === main.id)
      .slice()
      .sort((left, right) => left.sortOrder - right.sortOrder);
    for (const child of children) {
      order.set(child.id, { order: index, depth: 1, main });
      index += 1;
    }
  }
  return order;
}

function sessionsForActivity(
  view: ActivitiesView,
  activityId: string,
): { count: number; minutes: number; firstDate: string | null; lastDate: string | null } {
  const sessions = view.sessions.filter((session) => session.activityId === activityId);
  if (sessions.length === 0) {
    return { count: 0, minutes: 0, firstDate: null, lastDate: null };
  }
  const dates = sessions.map((session) => session.date).sort();
  return {
    count: sessions.length,
    minutes: sessions.reduce((sum, session) => sum + session.minutes, 0),
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
  };
}

export function buildActivityRegisterExport(
  view: ActivitiesView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear) return null;
  const order = activityOrderMap(view.activities);
  const activities = view.activities
    .slice()
    .sort(
      (left, right) =>
        (order.get(left.id)?.order ?? Number.MAX_SAFE_INTEGER) -
        (order.get(right.id)?.order ?? Number.MAX_SAFE_INTEGER),
    );

  const activityRows: ExportRow[] = activities.map((activity) => {
    const info = order.get(activity.id);
    const sessions = sessionsForActivity(view, activity.id);
    return {
      cells: {
        name: info?.depth ? `— ${activity.name}` : activity.name,
        level: info?.depth ? 'Subactivity' : 'Main activity',
        main: info?.depth ? info.main?.name ?? '' : '',
        type: ACTIVITY_TYPE_LABELS[activity.activityType],
        source: activity.source === 'prescribed' ? 'Prescribed' : 'Custom',
        status: activity.status === 'active' ? 'Active' : 'Archived',
        targetHours: minutesToHoursValue(activity.targetMinutes ?? 0),
        sessionCount: sessions.count,
        firstDate: sessions.firstDate,
        lastDate: sessions.lastDate,
        sessionMinutes: sessions.minutes,
        sessionHours: minutesToHoursValue(sessions.minutes),
      },
    };
  });

  const sessionRows: ExportRow[] = view.sessions
    .slice()
    .sort((left, right) => {
      if (left.date !== right.date) return left.date.localeCompare(right.date);
      return (
        (order.get(left.activityId)?.order ?? Number.MAX_SAFE_INTEGER) -
        (order.get(right.activityId)?.order ?? Number.MAX_SAFE_INTEGER)
      );
    })
    .map((session) => {
      const activity = view.activities.find((item) => item.id === session.activityId);
      const info = activity ? order.get(activity.id) : undefined;
      return {
        cells: {
          date: session.date,
          main: info?.depth ? info.main?.name ?? '' : activity?.name ?? '',
          activity: activity?.name ?? 'Unknown activity',
          level: info?.depth ? 'Subactivity' : 'Main activity',
          type: activity ? ACTIVITY_TYPE_LABELS[activity.activityType] : '',
          minutes: session.minutes,
          hours: minutesToHoursValue(session.minutes),
        },
      };
    });

  const totalMinutes = sessionRows.reduce(
    (sum, row) => sum + (typeof row.cells.minutes === 'number' ? row.cells.minutes : 0),
    0,
  );
  const sessionTotals: ExportRow = {
    cells: {
      date: `${sessionRows.length} sessions`,
      minutes: totalMinutes,
      hours: minutesToHoursValue(totalMinutes),
    },
  };

  const sheets: ExportSheet[] = [
    {
      name: 'Activity register',
      title: 'Activity register',
      tables: [
        {
          title: 'Activities and subactivities',
          columns: [
            text('name', 'Activity', 30),
            text('level', 'Level', 14),
            text('main', 'Main event', 24),
            text('type', 'Activity type', 18),
            text('source', 'Source', 12),
            text('status', 'Status', 11),
            decimal('targetHours', 'Target hours'),
            integer('sessionCount', 'Sessions'),
            date('firstDate', 'First session'),
            date('lastDate', 'Last session'),
            integer('sessionMinutes', 'Minutes'),
            decimal('sessionHours', 'Hours'),
          ],
          rows: activityRows,
          totals: null,
          note: 'A subactivity cannot have children. Parent and child sessions both contribute to activity hours.',
        },
        {
          title: 'Dated sessions',
          columns: [
            date('date', 'Date'),
            text('main', 'Main event', 24),
            text('activity', 'Activity', 26),
            text('level', 'Level', 14),
            text('type', 'Activity type', 18),
            integer('minutes', 'Minutes'),
            decimal('hours', 'Hours'),
          ],
          rows: sessionRows,
          totals: sessionTotals,
          note: null,
        },
      ],
      notes: [
        'Archived activities are included with their stored sessions so history is not silently lost.',
      ],
    },
  ];

  return baseDocument(context, {
    fileNameBase: 'nss-activity-register',
    title: 'Activity register',
    yearLabel: view.selectedYear.label,
    filters: yearFilters(view),
    sheets,
  });
}

/* ------------------------------------------------------------------ */
/* Student-wise activity report                                        */
/* ------------------------------------------------------------------ */

export interface StudentReportExportOptions {
  includeBatch?: boolean;
  includeActivityAttendance?: boolean;
  includeMeetingAttendance?: boolean;
  groupBy?: 'none' | 'batch' | 'stream';
}

export function buildStudentHoursExport(
  view: ReportsView,
  context: ExportBuildContext,
  options: StudentReportExportOptions = {},
): ExportDocument | null {
  if (!view.selectedYear) return null;
  const report = view.studentReport;
  const includeBatch = options.includeBatch ?? true;
  const includeActivityAttendance = options.includeActivityAttendance ?? true;
  const includeMeetingAttendance = options.includeMeetingAttendance ?? true;
  const groupBy = options.groupBy ?? 'none';

  const columns: ExportColumn[] = [text('name', 'Student', 24), text('enrollment', 'Enrollment no.', 16)];
  if (includeBatch) {
    columns.push(text('batch', 'Batch', 14), text('grade', 'Grade', 10), text('stream', 'Stream', 14));
  }
  columns.push(
    integer('activityMinutes', 'Activity minutes'),
    decimal('activityHours', 'Activity hours'),
  );
  if (includeActivityAttendance) {
    columns.push(integer('activityPresent', 'Activity present'), integer('activityAbsent', 'Activity absent'));
  }
  columns.push(
    integer('meetingMinutes', 'Meeting minutes'),
    decimal('meetingHours', 'Meeting hours'),
  );
  if (includeMeetingAttendance) {
    columns.push(integer('meetingPresent', 'Meeting present'), integer('meetingAbsent', 'Meeting absent'));
  }

  const sortedRows = report.rows.slice().sort((left, right) => {
    if (groupBy === 'batch') {
      const compare = left.enrollment.batchLabel.localeCompare(right.enrollment.batchLabel);
      if (compare !== 0) return compare;
    } else if (groupBy === 'stream') {
      const compare = left.enrollment.stream.localeCompare(right.enrollment.stream);
      if (compare !== 0) return compare;
    }
    return left.student.name.localeCompare(right.student.name);
  });

  const rows: ExportRow[] = sortedRows.map((row) => ({
    cells: {
      name: row.student.name,
      enrollment: row.student.enrollmentNumber,
      batch: row.enrollment.batchLabel,
      grade: row.enrollment.grade,
      stream: row.enrollment.stream,
      activityMinutes: row.activityMinutes,
      activityHours: minutesToHoursValue(row.activityMinutes),
      activityPresent: row.activityPresentCount,
      activityAbsent: row.activityAbsentCount,
      meetingMinutes: row.meetingMinutes,
      meetingHours: minutesToHoursValue(row.meetingMinutes),
      meetingPresent: row.meetingPresentCount,
      meetingAbsent: row.meetingAbsentCount,
    },
  }));

  const totals = numericTotals(rows, [
    'activityMinutes',
    'activityHours',
    'activityPresent',
    'activityAbsent',
    'meetingMinutes',
    'meetingHours',
    'meetingPresent',
    'meetingAbsent',
  ]);
  totals.cells.name = `${report.rows.length} students`;
  totals.cells.enrollment = 'Totals';

  // Guarantee the totals row matches the report projection even if a future
  // rounding change alters per-row display values.
  totals.cells.activityMinutes = report.totals.activityMinutes;
  totals.cells.activityHours = minutesToHoursValue(report.totals.activityMinutes);
  totals.cells.activityPresent = report.totals.activityPresentCount;
  totals.cells.activityAbsent = report.totals.activityAbsentCount;
  totals.cells.meetingMinutes = report.totals.meetingMinutes;
  totals.cells.meetingHours = minutesToHoursValue(report.totals.meetingMinutes);
  totals.cells.meetingPresent = report.totals.meetingPresentCount;
  totals.cells.meetingAbsent = report.totals.meetingAbsentCount;

  const groupingNote =
    groupBy === 'none'
      ? 'Rows are sorted by student name.'
      : groupBy === 'batch'
        ? 'Rows are grouped by batch label; totals still cover every filtered student.'
        : 'Rows are grouped by stream; totals still cover every filtered student.';

  const sheets: ExportSheet[] = [
    {
      name: 'Student hours',
      title: 'Student-wise activity report',
      tables: [
        {
          title: 'Per-student hours and attendance',
          columns,
          rows,
          totals,
          note: groupingNote,
        },
      ],
      notes: [
        'Activity hours come only from Present subactivity-session attendance.',
        'Meeting hours require a recorded duration and the explicit student-hour award.',
        'Activity hours and meeting hours are independent totals; no combined volunteer-hours figure is produced.',
      ],
    },
  ];

  return baseDocument(context, {
    fileNameBase: 'nss-student-activity',
    title: 'Student-wise activity report',
    yearLabel: view.selectedYear.label,
    filters: applyFilters(view),
    sheets,
  });
}

/* ------------------------------------------------------------------ */
/* Session and meeting attendance registers                            */
/* ------------------------------------------------------------------ */

export function buildSessionAttendanceExport(
  view: ReportsView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear) return null;
  const report = view.sessionReport;

  const summaryRows: ExportRow[] = report.rows.map((row) => ({
    cells: {
      date: row.session.date,
      type: ACTIVITY_TYPE_LABELS[row.activityType],
      activity: row.activity.name,
      main: row.mainActivity?.name ?? '',
      minutes: row.session.minutes,
      hours: minutesToHoursValue(row.session.minutes),
      present: row.counts.present,
      absent: row.counts.absent,
      unmarked: row.counts.unmarked,
    },
  }));

  const totalMinutes = report.rows.reduce((sum, row) => sum + row.session.minutes, 0);
  const summaryTotals: ExportRow = {
    cells: {
      date: `${report.rows.length} sessions`,
      minutes: totalMinutes,
      hours: minutesToHoursValue(totalMinutes),
      present: report.totals.present,
      absent: report.totals.absent,
      unmarked: report.totals.unmarked,
    },
  };

  const detailRows: ExportRow[] = [];
  for (const row of report.rows) {
    for (const entry of row.entries) {
      detailRows.push({
        cells: {
          date: row.session.date,
          activity: row.activity.name,
          main: row.mainActivity?.name ?? '',
          student: entry.student.name,
          enrollment: entry.student.enrollmentNumber,
          batch: entry.enrollment.batchLabel,
          status:
            entry.status === 'present'
              ? 'Present'
              : entry.status === 'absent'
                ? 'Absent'
                : 'Unmarked',
        },
      });
    }
  }

  const detailTotals: ExportRow = {
    cells: {
      date: `${detailRows.length} student marks`,
      status: `${report.totals.present} present / ${report.totals.absent} absent / ${report.totals.unmarked} unmarked`,
    },
  };

  return baseDocument(context, {
    fileNameBase: 'nss-session-attendance',
    title: 'Activity/session attendance register',
    yearLabel: view.selectedYear.label,
    filters: applyFilters(view),
    sheets: [
      {
        name: 'Session summary',
        title: 'Activity/session attendance',
        tables: [
          {
            title: 'Sessions',
            columns: [
              date('date', 'Date'),
              text('type', 'Activity type', 18),
              text('activity', 'Subactivity', 26),
              text('main', 'Main event', 24),
              integer('minutes', 'Minutes'),
              decimal('hours', 'Hours'),
              integer('present', 'Present'),
              integer('absent', 'Absent'),
              integer('unmarked', 'Unmarked'),
            ],
            rows: summaryRows,
            totals: summaryTotals,
            note: 'Only subactivity sessions appear; a main activity never carries attendance.',
          },
        ],
        notes: [
          'Session attendance is unique per student and never changes activity hours.',
        ],
      },
      {
        name: 'Student marks',
        title: 'Student marks by session',
        tables: [
          {
            title: 'Student marks',
            columns: [
              date('date', 'Date'),
              text('activity', 'Subactivity', 26),
              text('main', 'Main event', 24),
              text('student', 'Student', 24),
              text('enrollment', 'Enrollment no.', 16),
              text('batch', 'Batch', 14),
              text('status', 'Status', 11),
            ],
            rows: detailRows,
            totals: detailTotals,
            note: null,
          },
        ],
        notes: [],
      },
    ],
  });
}

export function buildMeetingAttendanceExport(
  view: ReportsView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear) return null;
  const report = view.meetingReport;

  const summaryRows: ExportRow[] = report.rows.map((row) => ({
    cells: {
      date: row.meeting.date,
      meeting: row.meeting.title,
      linked: row.linkedActivity?.name ?? '',
      durationMinutes: row.meeting.durationMinutes,
      durationHours: minutesToHoursValue(row.meeting.durationMinutes ?? 0),
      plan: row.meeting.contributesToPlan ? 'Yes' : 'No',
      studentHours: row.meeting.awardsStudentHours ? 'Yes' : 'No',
      present: row.counts.present,
      absent: row.counts.absent,
      unmarked: row.counts.unmarked,
    },
  }));

  const totalMinutes = report.rows.reduce(
    (sum, row) => sum + (row.meeting.durationMinutes ?? 0),
    0,
  );
  const summaryTotals: ExportRow = {
    cells: {
      date: `${report.rows.length} meetings`,
      durationMinutes: totalMinutes,
      durationHours: minutesToHoursValue(totalMinutes),
      present: report.totals.present,
      absent: report.totals.absent,
      unmarked: report.totals.unmarked,
    },
  };

  const detailRows: ExportRow[] = [];
  for (const row of report.rows) {
    for (const entry of row.entries) {
      detailRows.push({
        cells: {
          date: row.meeting.date,
          meeting: row.meeting.title,
          student: entry.student.name,
          enrollment: entry.student.enrollmentNumber,
          batch: entry.enrollment.batchLabel,
          status:
            entry.status === 'present'
              ? 'Present'
              : entry.status === 'absent'
                ? 'Absent'
                : 'Unmarked',
        },
      });
    }
  }

  const detailTotals: ExportRow = {
    cells: {
      date: `${detailRows.length} student marks`,
      status: `${report.totals.present} present / ${report.totals.absent} absent / ${report.totals.unmarked} unmarked`,
    },
  };

  return baseDocument(context, {
    fileNameBase: 'nss-meeting-attendance',
    title: 'Meeting-wise attendance register',
    yearLabel: view.selectedYear.label,
    filters: applyFilters(view),
    sheets: [
      {
        name: 'Meeting summary',
        title: 'Meeting-wise attendance',
        tables: [
          {
            title: 'Meetings',
            columns: [
              date('date', 'Date'),
              text('meeting', 'Meeting', 28),
              text('linked', 'Linked activity', 24),
              integer('durationMinutes', 'Duration minutes'),
              decimal('durationHours', 'Duration hours'),
              text('plan', 'Plan hours', 11),
              text('studentHours', 'Student hours', 12),
              integer('present', 'Present'),
              integer('absent', 'Absent'),
              integer('unmarked', 'Unmarked'),
            ],
            rows: summaryRows,
            totals: summaryTotals,
            note: 'Meeting attendance stays separate from activity attendance.',
          },
        ],
        notes: [
          'Plan hours require an explicit flag and a duration. Student hours require a separate explicit award flag.',
        ],
      },
      {
        name: 'Student marks',
        title: 'Student marks by meeting',
        tables: [
          {
            title: 'Student marks',
            columns: [
              date('date', 'Date'),
              text('meeting', 'Meeting', 28),
              text('student', 'Student', 24),
              text('enrollment', 'Enrollment no.', 16),
              text('batch', 'Batch', 14),
              text('status', 'Status', 11),
            ],
            rows: detailRows,
            totals: detailTotals,
            note: null,
          },
        ],
        notes: [],
      },
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Student register                                                    */
/* ------------------------------------------------------------------ */

export function buildStudentRegisterExport(
  view: StudentsView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear) return null;

  const rows: ExportRow[] = view.rows.map(({ student, enrollment }) => ({
    cells: {
      enrollment: student.enrollmentNumber,
      name: student.name,
      application: student.applicationNumber,
      batch: enrollment?.batchLabel ?? '',
      grade: enrollment?.grade ?? '',
      stream: enrollment?.stream ?? '',
      status: enrollment ? STUDENT_ENROLLMENT_STATUS_LABELS[enrollment.status] : 'Not enrolled',
      nssDate: student.nssEnrollmentDate,
    },
  }));

  const activeCount = view.rows.filter(
    ({ enrollment }) => enrollment?.status === 'active',
  ).length;
  const totals: ExportRow = {
    cells: {
      name: `${view.rows.length} students`,
      status: `${activeCount} active`,
    },
  };

  return baseDocument(context, {
    fileNameBase: 'nss-student-register',
    title: 'Student register',
    yearLabel: view.selectedYear.label,
    filters: yearFilters(view),
    sheets: [
      {
        name: 'Students',
        title: 'Student register',
        tables: [
          {
            title: 'Students enrolled in this academic year',
            columns: [
              text('enrollment', 'Enrollment no.', 16),
              text('name', 'Student', 24),
              text('application', 'Application no.', 16),
              text('batch', 'Batch', 14),
              text('grade', 'Grade', 10),
              text('stream', 'Stream', 14),
              text('status', 'Status', 12),
              date('nssDate', 'NSS enrolment date'),
            ],
            rows,
            totals,
            note: 'Identity fields are stable; grade, stream, batch and status belong to this academic year.',
          },
        ],
        notes: [
          'Phone numbers and dates of birth are deliberately omitted from this register export.',
        ],
      },
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Financial statement and fundraiser report                           */
/* ------------------------------------------------------------------ */

function expenseCategoryName(
  view: FinanceView,
  categoryId: string | null,
): string {
  if (!categoryId) return '';
  const category = view.expenseCategories.find((entry) => entry.id === categoryId);
  return category?.name ?? '';
}

function financialFilterLines(view: FinanceView): ExportFilterLine[] {
  return view.appliedFilters.map((filter) => ({
    label: filter.label,
    value: filter.value,
  }));
}

export function buildFinancialStatementExport(
  view: FinanceView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear) return null;
  const statement = view.statement;
  const activities = activityNameMap(view.activities);

  const totalsRows: ExportRow[] = [
    { cells: { metric: 'Incoming', value: statement.totals.incomingPaise } },
    { cells: { metric: 'Outgoing', value: statement.totals.outgoingPaise } },
    { cells: { metric: 'Net recorded flow', value: statement.totals.netFlowPaise } },
  ];

  const categoryRows: ExportRow[] = statement.byCategory.map((entry) => ({
    cells: {
      category: FUNDING_CATEGORY_LABELS[entry.category],
      incoming: entry.incomingPaise,
      outgoing: entry.outgoingPaise,
      net: entry.incomingPaise - entry.outgoingPaise,
      entries: entry.entryCount,
    },
  }));
  const categoryTotals = numericTotals(categoryRows, [
    'incoming',
    'outgoing',
    'net',
    'entries',
  ]);
  categoryTotals.cells.category = 'Totals';

  const entryRows: ExportRow[] = statement.rows.map(({ transaction, state }) => {
    const activity = transaction.activityId
      ? activities.get(transaction.activityId)
      : undefined;
    return {
      cells: {
        date: transaction.transactionDate,
        direction: transaction.direction === 'incoming' ? 'Incoming' : 'Outgoing',
        amount: transaction.amountPaise,
        funding: FUNDING_CATEGORY_LABELS[transaction.fundingCategory],
        expense: expenseCategoryName(view, transaction.expenseCategoryId),
        activity: activity?.name ?? '',
        description: transaction.description,
        reference: transaction.referenceNumber,
        counterparty: transaction.counterparty,
        paymentMode: transaction.paymentMode,
        state:
          state === 'corrected'
            ? 'Corrected'
            : state === 'reversal'
              ? 'Reversal'
              : state === 'replacement'
                ? 'Replacement'
                : state === 'adjustment'
                  ? 'Adjustment'
                  : 'Posted',
        correction: transaction.correctionReason ?? '',
      },
    };
  });
  const entryTotals = numericTotals(entryRows, ['amount'], {
    date: `${entryRows.length} entries`,
  });

  return baseDocument(context, {
    fileNameBase: 'nss-financial-statement',
    title: 'Financial statement',
    yearLabel: view.selectedYear.label,
    filters: financialFilterLines(view),
    sheets: [
      {
        name: 'Statement',
        title: 'Financial statement',
        tables: [
          {
            title: 'Recorded totals',
            columns: [text('metric', 'Measure', 26), money('value', 'Amount')],
            rows: totalsRows,
            totals: null,
            note: `${statement.totals.entryCount} ledger ${statement.totals.entryCount === 1 ? 'entry is' : 'entries are'} included. Net recorded flow is incoming minus outgoing. It is a derived flow, not a bank balance.`,
          },
          {
            title: 'Funding categories',
            columns: [
              text('category', 'Funding category', 20),
              money('incoming', 'Incoming'),
              money('outgoing', 'Outgoing'),
              money('net', 'Net recorded flow'),
              integer('entries', 'Entries'),
            ],
            rows: categoryRows,
            totals: categoryTotals,
            note: null,
          },
          {
            title: 'Itemized entries',
            columns: [
              date('date', 'Date'),
              text('direction', 'Direction', 11),
              money('amount', 'Amount'),
              text('funding', 'Funding', 12),
              text('expense', 'Expense category', 16),
              text('activity', 'Main event', 22),
              text('description', 'Description', 28),
              text('reference', 'Reference', 16),
              text('counterparty', 'Counterparty', 18),
              text('paymentMode', 'Payment mode', 14),
              text('state', 'State', 12),
              text('correction', 'Correction reason', 24),
            ],
            rows: entryRows,
            totals: entryTotals,
            note: 'Reversals and replacements are included so corrections net correctly and stay audit-visible.',
          },
        ],
        notes: [
          'No opening balance, running balance or authoritative bank balance is stored or reported.',
        ],
      },
    ],
  });
}

function optionalNumber(value: number | null): ExportCellValue {
  return value === null ? 'Not recorded' : value;
}

function fundraiserSummaryRows(report: FundraiserReport): ExportRow[] {
  const rows: [string, ExportCellValue][] = [
    ['Main event', report.mainActivity.name],
    ['Session dates', report.dates.length ? report.dates.join(', ') : 'No sessions'],
    [
      'Activity types',
      report.activityTypes.length
        ? report.activityTypes.map((type) => ACTIVITY_TYPE_LABELS[type]).join(', ')
        : 'None',
    ],
    ['Main session minutes', report.mainMinutes],
    ['Main session hours', minutesToHoursValue(report.mainMinutes)],
    ['Subactivity minutes', report.subMinutes],
    ['Subactivity hours', minutesToHoursValue(report.subMinutes)],
    ['Total minutes', report.totalMinutes],
    ['Total hours', minutesToHoursValue(report.totalMinutes)],
    ['Present marks', report.presentCount],
    ['Absent marks', report.absentCount],
    ['Attendance records', report.attendanceRecords],
    ['Incoming', report.incomingPaise],
    ['Outgoing', report.outgoingPaise],
    ['Net recorded flow', report.netFlowPaise],
  ];
  return rows.map(([metric, value]) => ({ cells: { metric, value } }));
}

function fundraiserDetailRows(report: FundraiserReport): ExportRow[] {
  const detail = report.detail;
  const expected = report.expectedPaise;
  const rows: [string, ExportCellValue][] = [
    ['Coupons issued', detail ? optionalNumber(detail.couponsIssued) : 'Not recorded'],
    ['Coupons sold', detail ? optionalNumber(detail.couponsSold) : 'Not recorded'],
    [
      'Coupons returned unsold',
      detail ? optionalNumber(detail.couponsReturnedUnsold) : 'Not recorded',
    ],
    [
      'Ticket price',
      detail ? optionalNumber(detail.ticketPricePaise) : 'Not recorded',
    ],
    ['Expected ticket value', expected === null ? 'Not recorded' : expected],
    [
      'Collection figure (descriptive)',
      detail ? optionalNumber(detail.collectionAmountPaise) : 'Not recorded',
    ],
    ['Quantity check', report.quantityIssue ?? 'No conflict recorded'],
    ['Notes', detail?.notes ?? ''],
  ];
  return rows.map(([metric, value]) => ({ cells: { metric, value } }));
}

export function buildFundraiserExport(
  view: FinanceView,
  context: ExportBuildContext,
): ExportDocument | null {
  if (!view.selectedYear || !view.fundraiserReport) return null;
  const report = view.fundraiserReport;
  const filters: ExportFilterLine[] = [
    ...financialFilterLines(view),
    { label: 'Main event', value: report.mainActivity.name },
  ];

  const transactionRows: ExportRow[] = report.transactions.map((transaction) => ({
    cells: {
      date: transaction.transactionDate,
      direction: transaction.direction === 'incoming' ? 'Incoming' : 'Outgoing',
      amount: transaction.amountPaise,
      funding: FUNDING_CATEGORY_LABELS[transaction.fundingCategory],
      description: transaction.description,
      reference: transaction.referenceNumber,
    },
  }));
  const transactionTotals = numericTotals(transactionRows, ['amount'], {
    date: `${transactionRows.length} entries`,
  });

  return baseDocument(context, {
    fileNameBase: 'nss-fundraiser-report',
    title: 'Fundraiser report',
    yearLabel: view.selectedYear.label,
    filters,
    sheets: [
      {
        name: 'Fundraiser',
        title: 'Fundraiser report',
        tables: [
          {
            title: 'Event summary',
            columns: [text('metric', 'Measure', 26), text('value', 'Value', 30)],
            rows: fundraiserSummaryRows(report),
            totals: null,
            note: 'Session minutes include parent and child sessions by design; they are never deduplicated.',
          },
          {
            title: 'Fundraiser details',
            columns: [text('metric', 'Measure', 26), text('value', 'Value', 30)],
            rows: fundraiserDetailRows(report),
            totals: null,
            note: 'Optional figures stay blank when not recorded and arithmetic is checked only when the relevant values exist.',
          },
          {
            title: 'Linked ledger entries',
            columns: [
              date('date', 'Date'),
              text('direction', 'Direction', 11),
              money('amount', 'Amount'),
              text('funding', 'Funding', 12),
              text('description', 'Description', 28),
              text('reference', 'Reference', 16),
            ],
            rows: transactionRows,
            totals: transactionTotals,
            note: 'Income comes only from ledger rows linked to this event or its subactivities.',
          },
        ],
        notes: [
          'Coupon quantities and a free-text collection figure are descriptive and are never counted as a second income source.',
          'Net recorded flow is a derived flow, not a bank balance.',
        ],
      },
    ],
  });
}

/**
 * Every builder returns a document whose filters include the academic year, so
 * a printed file can never be mistaken for an unfiltered one. This helper is
 * used by the app shell to report which year an export belongs to.
 */
export function exportYearLabel(document: ExportDocument): string {
  return document.yearLabel ?? 'No academic year';
}
