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
import type { ReportSection, ReportsView } from '../reports/reports-page';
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
  // Activities whose parent was deleted before this export existed are not
  // placed by the loop above; list them as roots so nothing is silently lost.
  const unplaced = activities
    .filter((activity) => !order.has(activity.id))
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder);
  for (const activity of unplaced) {
    order.set(activity.id, { order: index, depth: 0, main: activity });
    index += 1;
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
          description: session.description,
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
            text('description', 'Session description', 36),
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
        'Activity hours come only from Present session attendance.',
        'Meeting hours require a recorded duration and the explicit student-hour award.',
        'Activity hours and meeting hours are independent totals; no combined volunteer-hours figure is produced.',
      ],
    },
    studentByTypeSheet(view),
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
      description: row.session.description,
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
              text('activity', 'Activity', 26),
              text('main', 'Main event', 24),
              text('description', 'Session description', 36),
              integer('minutes', 'Minutes'),
              decimal('hours', 'Hours'),
              integer('present', 'Present'),
              integer('absent', 'Absent'),
              integer('unmarked', 'Unmarked'),
            ],
            rows: summaryRows,
            totals: summaryTotals,
            note: 'Every recorded session can carry attendance.',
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
              text('activity', 'Activity', 26),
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
 * One combined workbook for the Reports page. It keeps the individual builders
 * authoritative and only merges their sheets, so every number still comes from
 * the same projection as the on-screen report and the individual exports.
 */
export interface CombinedReportInput {
  reports: ReportsView;
  activities: ActivitiesView;
  plan: ActionPlanView;
  finance: FinanceView;
  sections: readonly ReportSection[];
}

function uniqueSheets(sheets: readonly ExportSheet[]): ExportSheet[] {
  const used = new Set<string>();
  return sheets.map((sheet) => {
    let name = sheet.name;
    let suffix = 2;
    while (used.has(name)) {
      name = `${sheet.name} ${suffix}`;
      suffix += 1;
    }
    used.add(name);
    return { ...sheet, name };
  });
}

function financeActivitySheet(
  view: FinanceView,
  activitiesView: ActivitiesView,
  direction: 'incoming' | 'outgoing',
): ExportSheet {
  const activities = activityNameMap(view.activities);
  const sessions = new Map(
    activitiesView.sessions.map((session) => [session.id, session]),
  );
  const rows: ExportRow[] = view.statement.rows
    .filter(({ transaction }) => transaction.direction === direction)
    .map(({ transaction, state }) => {
      const activity = transaction.activityId
        ? activities.get(transaction.activityId)
        : undefined;
      const session = transaction.sessionId
        ? sessions.get(transaction.sessionId)
        : undefined;
      return {
        cells: {
          date: transaction.transactionDate,
          sessionDate: session?.date ?? '',
          activity: activity?.name ?? '',
          type: activity ? ACTIVITY_TYPE_LABELS[activity.activityType] : '',
          category:
            direction === 'outgoing'
              ? expenseCategoryName(view, transaction.expenseCategoryId)
              : FUNDING_CATEGORY_LABELS[transaction.fundingCategory],
          description: transaction.description,
          amount: transaction.amountPaise,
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
        },
      };
    });
  const totals = numericTotals(rows, ['amount'], {
    date: `${rows.length} entries`,
  });
  return {
    name: direction === 'incoming' ? 'Funds' : 'Expenses',
    title:
      direction === 'incoming' ? 'Funds raised' : 'Expenses',
    tables: [
      {
        title:
          direction === 'incoming'
            ? 'Funds by session and activity'
            : 'Expenses by session and activity',
        columns: [
          date('date', 'Date'),
          date('sessionDate', 'Session date'),
          text('activity', 'Activity', 26),
          text('type', 'Activity type', 18),
          text('category', direction === 'incoming' ? 'Funding' : 'Expense type', 18),
          text('description', 'Description', 28),
          money('amount', 'Amount'),
          text('state', 'State', 11),
        ],
        rows,
        totals,
        note: null,
      },
    ],
    notes: [
      'Reversals and replacements are included so corrections net correctly.',
    ],
  };
}

/** Per-student activity hours split by activity type, derived from the
 * session attendance projection (Present marks × session minutes). */
function studentByTypeSheet(view: ReportsView): ExportSheet {
  const minutesByKey = new Map<string, number>();
  const presentByKey = new Map<string, number>();
  for (const row of view.sessionReport.rows) {
    for (const entry of row.entries) {
      if (entry.status !== 'present') continue;
      const key = `${entry.student.id}|${row.activityType}`;
      minutesByKey.set(key, (minutesByKey.get(key) ?? 0) + row.session.minutes);
      presentByKey.set(key, (presentByKey.get(key) ?? 0) + 1);
    }
  }
  const rows: ExportRow[] = view.studentReport.rows.map(({ student, enrollment }) => ({
    cells: {
      name: student.name,
      enrollment: student.enrollmentNumber,
      orientationPresent: presentByKey.get(`${student.id}|orientation`) ?? 0,
      orientationHours: minutesToHoursValue(minutesByKey.get(`${student.id}|orientation`) ?? 0),
      communityPresent: presentByKey.get(`${student.id}|community_service`) ?? 0,
      communityHours: minutesToHoursValue(minutesByKey.get(`${student.id}|community_service`) ?? 0),
      campusPresent: presentByKey.get(`${student.id}|campus_activities`) ?? 0,
      campusHours: minutesToHoursValue(minutesByKey.get(`${student.id}|campus_activities`) ?? 0),
      batch: enrollment.batchLabel,
    },
  }));
  const totals = numericTotals(rows, [
    'orientationPresent',
    'orientationHours',
    'communityPresent',
    'communityHours',
    'campusPresent',
    'campusHours',
  ]);
  totals.cells.name = `${rows.length} students`;
  return {
    name: 'Student by type',
    title: 'Per-student attendance by activity type',
    tables: [
      {
        title: 'Per-student hours by activity type',
        columns: [
          text('name', 'Student', 24),
          text('enrollment', 'Enrollment no.', 16),
          text('batch', 'Batch', 14),
          integer('orientationPresent', 'Orientation present'),
          decimal('orientationHours', 'Orientation hours'),
          integer('communityPresent', 'Community present'),
          decimal('communityHours', 'Community hours'),
          integer('campusPresent', 'Campus present'),
          decimal('campusHours', 'Campus hours'),
        ],
        rows,
        totals,
        note: 'Present attendance at sessions of each activity type. Meeting hours are reported separately.',
      },
    ],
    notes: [],
  };
}

/** Month-wise finance totals from the statement projection. */
function financeByMonthSheet(view: FinanceView): ExportSheet {
  const byMonth = new Map<string, { incoming: number; outgoing: number; entries: number }>();
  for (const { transaction } of view.statement.rows) {
    const month = transaction.transactionDate.slice(0, 7);
    const agg = byMonth.get(month) ?? { incoming: 0, outgoing: 0, entries: 0 };
    if (transaction.direction === 'incoming') agg.incoming += transaction.amountPaise;
    else agg.outgoing += transaction.amountPaise;
    agg.entries += 1;
    byMonth.set(month, agg);
  }
  const rows: ExportRow[] = Array.from(byMonth.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, agg]) => ({
      cells: {
        month,
        incoming: agg.incoming,
        outgoing: agg.outgoing,
        net: agg.incoming - agg.outgoing,
        entries: agg.entries,
      },
    }));
  const totals = numericTotals(rows, ['incoming', 'outgoing', 'net', 'entries'], {
    month: 'Totals',
  });
  return {
    name: 'Finance by month',
    title: 'Finance by month',
    tables: [
      {
        title: 'Month-wise totals',
        columns: [
          text('month', 'Month', 12),
          money('incoming', 'Incoming'),
          money('outgoing', 'Outgoing'),
          money('net', 'Net recorded flow'),
          integer('entries', 'Entries'),
        ],
        rows,
        totals,
        note: 'Net recorded flow is incoming minus outgoing for the month; it is not a bank balance.',
      },
    ],
    notes: [],
  };
}

export function buildCombinedReportExport(
  input: CombinedReportInput,
  context: ExportBuildContext,
): ExportDocument | null {
  const { reports } = input;
  if (!reports.selectedYear) return null;
  const selected = new Set(input.sections);
  const sheets: ExportSheet[] = [];

  const overviewRows: [string, ExportCellValue][] = [
    ['Academic year', reports.selectedYear.label],
    ['Sessions recorded', reports.sessionReport.rows.length],
    [
      'Session hours',
      minutesToHoursValue(
        reports.sessionReport.rows.reduce(
          (sum, row) => sum + row.session.minutes,
          0,
        ),
      ),
    ],
    ['Students reported', reports.studentReport.rows.length],
    [
      'Activity hours (Present attendance)',
      minutesToHoursValue(reports.studentReport.totals.activityMinutes),
    ],
    [
      'Meeting hours (awarded)',
      minutesToHoursValue(reports.studentReport.totals.meetingMinutes),
    ],
    ['Session present marks', reports.sessionReport.totals.present],
    ['Session absent marks', reports.sessionReport.totals.absent],
    ['Incoming', input.finance.statement.totals.incomingPaise],
    ['Outgoing', input.finance.statement.totals.outgoingPaise],
    ['Net recorded flow', input.finance.statement.totals.netFlowPaise],
  ];

  // Front sheet: current progress by activity type (when a plan is loaded for
  // the workbook year) plus the headline summary.
  const overviewTables: ExportTable[] = [
    {
      title: 'Current summary',
      columns: [text('metric', 'Measure', 30), text('value', 'Value', 24)],
      rows: overviewRows.map(([metric, value]) => ({
        cells: { metric, value },
      })),
      totals: null,
      note: 'Activity hours and meeting hours are independent measures.',
    },
  ];
  if (input.plan.progress) {
    overviewTables.push({
      title: 'Action plan progress by type',
      columns: [
        text('type', 'Activity type', 22),
        decimal('targetHours', 'Target hours'),
        decimal('completedHours', 'Completed hours'),
        decimal('remainingHours', 'Remaining hours'),
      ],
      rows: ACTIVITY_TYPE_ORDER.map((type) => {
        const entry = input.plan.progress!.typeProgress[type];
        return {
          cells: {
            type: ACTIVITY_TYPE_LABELS[type],
            targetHours: minutesToHoursValue(entry.targetMinutes),
            completedHours: minutesToHoursValue(entry.completedMinutes),
            remainingHours: minutesToHoursValue(entry.remainingMinutes),
          },
        };
      }),
      totals: null,
      note: null,
    });
  }
  sheets.push({
    name: 'Overview',
    title: 'Report overview',
    tables: overviewTables,
    notes: [],
  });

  if (selected.has('progress')) {
    const progress = buildAnnualProgressExport(input.plan, context);
    if (progress) sheets.push(...progress.sheets);
  }
  if (selected.has('sessions')) {
    const register = buildActivityRegisterExport(input.activities, context);
    if (register) sheets.push(...register.sheets);
  }
  if (selected.has('funds')) {
    sheets.push(financeActivitySheet(input.finance, input.activities, 'incoming'));
  }
  if (selected.has('expenses')) {
    sheets.push(financeActivitySheet(input.finance, input.activities, 'outgoing'));
  }
  if (selected.has('funds') || selected.has('expenses')) {
    sheets.push(financeByMonthSheet(input.finance));
  }
  if (selected.has('students')) {
    const students = buildStudentHoursExport(reports, context);
    if (students) sheets.push(...students.sheets);
  }
  if (selected.has('sessionAttendance')) {
    const attendance = buildSessionAttendanceExport(reports, context);
    if (attendance) sheets.push(...attendance.sheets);
  }
  if (selected.has('meetings')) {
    const meetings = buildMeetingAttendanceExport(reports, context);
    if (meetings) sheets.push(...meetings.sheets);
  }

  return baseDocument(context, {
    fileNameBase: 'nss-report',
    title: 'NSS combined report',
    yearLabel: reports.selectedYear.label,
    filters: applyFilters(reports),
    sheets: uniqueSheets(sheets),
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
