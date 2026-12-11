import { describe, expect, it } from 'vitest';
import {
  type AcademicYear,
  type ActionPlan,
  type ActivityDefinition,
} from '../src/domain/action-plan';
import type { Activity, ActivitySession } from '../src/domain/activity';
import type { ActivityAttendance, Meeting, MeetingAttendance } from '../src/domain/attendance';
import {
  buildFinancialStatement,
  buildFundraiserReport,
  describeFinancialFilters,
  emptyFinancialFilters,
  type ExpenseCategory,
  type FinancialTransaction,
  type FundraiserDetail,
} from '../src/domain/finance';
import { buildPlanProgress, buildPlanContributions } from '../src/domain/plan-progress';
import {
  buildMeetingAttendanceReport,
  buildSessionAttendanceReport,
  buildStudentHoursReport,
  buildStudentReport,
  emptyReportFilters,
  type ReportSource,
} from '../src/domain/student-hours';
import type { Student, StudentEnrollment } from '../src/domain/student';
import { emptyStudentImportMapping } from '../src/domain/student-import';
import type { UnitProfile } from '../src/domain/settings';
import type { ActionPlanView } from '../src/features/action-plan/action-plan-page';
import type { ActivitiesView } from '../src/features/activities/activities-page';
import type { FinanceView } from '../src/features/finance/finance-page';
import type { ReportsView } from '../src/features/reports/reports-page';
import type { StudentsView } from '../src/features/students/students-page';
import {
  buildActivityRegisterExport,
  buildAnnualProgressExport,
  buildFinancialStatementExport,
  buildFundraiserExport,
  buildMeetingAttendanceExport,
  buildSessionAttendanceExport,
  buildStudentHoursExport,
  buildStudentRegisterExport,
  buildStudentReportExport,
} from '../src/features/exports/export-documents';
import {
  columnLabel,
  exportFileName,
  formatExportDate,
  formatExportValue,
  minutesToHoursValue,
  paiseToRupeesValue,
  sanitizeSheetName,
  type ExportDocument,
} from '../src/features/exports/export-document';
import {
  documentNeedsRaster,
  needsRasterText,
  renderPdf,
} from '../src/features/exports/export-pdf';
import { renderXlsx } from '../src/features/exports/export-xlsx';
import { buildWorkbookSheets } from '../src/features/exports/export-workbook';

const now = '2026-12-09T10:30:00.000Z';

const profile: UnitProfile = {
  id: 'unit-profile',
  schoolName: 'Government Higher Secondary School',
  nssUnitNumber: 'Unit 42',
  programmeOfficerName: 'A. Officer',
  reportHeaderNote: 'NSS Annual Report',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};
const context = { profile, now };

const year: AcademicYear = {
  id: 'year-1',
  label: '2026-27',
  startDate: '2026-06-01',
  endDate: '2027-05-31',
  status: 'active',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const plan: ActionPlan = {
  id: 'plan-1',
  academicYearId: year.id,
  copiedFromPlanId: null,
  typeTargets: { orientation: 120, community_service: 180, campus_activities: 60 },
  notes: '',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const definition: ActivityDefinition = {
  id: 'def-1',
  actionPlanId: plan.id,
  source: 'prescribed',
  prescribedKey: 'orientation-induction',
  activityType: 'orientation',
  name: 'Induction Programme',
  description: '',
  targetMinutes: 120,
  sortOrder: 1,
  locked: true,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const main: Activity = {
  id: 'activity-main',
  actionPlanId: plan.id,
  parentActivityId: null,
  definitionId: definition.id,
  source: 'custom',
  prescribedKey: null,
  activityType: 'orientation',
  name: 'Community Outreach',
  description: '',
  status: 'active',
  targetMinutes: 120,
  fundingCategory: 'general',
  sortOrder: 1,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const sub: Activity = {
  ...main,
  id: 'activity-sub',
  parentActivityId: main.id,
  definitionId: null,
  name: 'Village Cleanup',
  activityType: 'community_service',
  fundingCategory: null,
  sortOrder: 1,
};

const mainSession: ActivitySession = {
  id: 'session-main',
  activityId: main.id,
  date: '2026-09-10',
  minutes: 60,
  description: '',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const subSession: ActivitySession = {
  id: 'session-sub',
  activityId: sub.id,
  date: '2026-09-12',
  minutes: 120,
  description: '',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const studentA: Student = {
  id: 'student-a',
  enrollmentNumber: 'NSS-001',
  normalizedEnrollmentNumber: 'NSS-001',
  applicationNumber: 'APP-1',
  name: 'Anita Example',
  phone: '9999999999',
  dateOfBirth: '2008-01-15',
  gender: '',
  bloodType: '',
  nssEnrollmentDate: '2026-06-10',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const studentB: Student = {
  ...studentA,
  id: 'student-b',
  enrollmentNumber: 'NSS-002',
  normalizedEnrollmentNumber: 'NSS-002',
  applicationNumber: 'APP-2',
  name: 'Binu Example',
  phone: '',
  dateOfBirth: null,
};

const enrollmentA: StudentEnrollment = {
  id: 'enrollment-a',
  studentId: studentA.id,
  academicYearId: year.id,
  batchLabel: 'Plus One',
  grade: '11',
  stream: 'Science',
  status: 'active',
  startDate: '2026-06-01',
  endDate: null,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const enrollmentB: StudentEnrollment = {
  ...enrollmentA,
  id: 'enrollment-b',
  studentId: studentB.id,
  batchLabel: 'Plus Two',
  grade: '12',
  stream: 'Commerce',
};

const attendance: ActivityAttendance[] = [
  {
    id: 'attendance-a',
    sessionId: subSession.id,
    studentId: studentA.id,
    status: 'present',
    recordedAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
  {
    id: 'attendance-b',
    sessionId: subSession.id,
    studentId: studentB.id,
    status: 'absent',
    recordedAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
];

const meeting: Meeting = {
  id: 'meeting-1',
  academicYearId: year.id,
  date: '2026-09-20',
  title: 'Monthly NSS meeting',
  description: '',
  durationMinutes: 60,
  linkedActivityId: sub.id,
  linkedSessionId: null,
  contributesToPlan: true,
  awardsStudentHours: true,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const meetingAttendance: MeetingAttendance[] = [
  {
    id: 'meeting-attendance-a',
    meetingId: meeting.id,
    studentId: studentA.id,
    status: 'present',
    recordedAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
  {
    id: 'meeting-attendance-b',
    meetingId: meeting.id,
    studentId: studentB.id,
    status: 'absent',
    recordedAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
];

const expenseCategory: ExpenseCategory = {
  id: 'expense-refreshment',
  name: 'Refreshment',
  normalizedName: 'refreshment',
  active: true,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const transactions: FinancialTransaction[] = [
  {
    id: 'tx-in',
    academicYearId: year.id,
    direction: 'incoming',
    amountPaise: 500_000,
    transactionDate: '2026-09-01',
    fundingCategory: 'general',
    expenseCategoryId: null,
    activityId: sub.id,
    sessionId: null,
    description: 'General donation',
    referenceNumber: 'REF-1',
    counterparty: 'Donor',
    paymentMode: 'Cash',
    notes: '',
    kind: 'standard',
    reversesTransactionId: null,
    replacementForTransactionId: null,
    correctionReason: null,
    correctionDate: null,
    correctionReference: null,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
  {
    id: 'tx-out',
    academicYearId: year.id,
    direction: 'outgoing',
    amountPaise: 12_345,
    transactionDate: '2026-09-13',
    fundingCategory: 'general',
    expenseCategoryId: expenseCategory.id,
    activityId: main.id,
    sessionId: null,
    description: 'Refreshments',
    referenceNumber: 'REF-2',
    counterparty: 'Vendor',
    paymentMode: 'UPI',
    notes: '',
    kind: 'standard',
    reversesTransactionId: null,
    replacementForTransactionId: null,
    correctionReason: null,
    correctionDate: null,
    correctionReference: null,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
];

const fundraiserDetail: FundraiserDetail = {
  id: 'fundraiser-1',
  mainActivityId: main.id,
  couponsIssued: 10,
  couponsSold: 8,
  couponsReturnedUnsold: 1,
  ticketPricePaise: 5_000,
  collectionAmountPaise: 40_000,
  notes: 'Coupon sale',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const source: ReportSource = {
  actionPlanId: plan.id,
  academicYearId: year.id,
  activities: [main, sub],
  sessions: [mainSession, subSession],
  attendance,
  meetings: [meeting],
  meetingAttendance,
  students: [studentA, studentB],
  enrollments: [enrollmentA, enrollmentB],
  filters: emptyReportFilters(),
};

const progress = buildPlanProgress(
  plan,
  [definition],
  buildPlanContributions([main, sub], [mainSession, subSession], [meeting]),
);
const studentReport = buildStudentHoursReport(source);
const sessionReport = buildSessionAttendanceReport(source);
const meetingReport = buildMeetingAttendanceReport(source);

function reportsView(): ReportsView {
  return {
    selectedYear: year,
    language: 'en',
    tab: 'attendance',
    studentReport,
    sessionReport,
    meetingReport,
    activities: [main, sub],
    expenseCategories: [expenseCategory],
    transactions,
    statement: buildFinancialStatement({
      transactions,
      activities: [main, sub],
      filters: emptyFinancialFilters(),
    }),
    loading: false,
    loadError: null,
  };
}

function actionPlanView(): ActionPlanView {
  return {
    years: [year],
    plans: [plan],
    definitions: [definition],
    selectedYear: year,
    selectedPlan: plan,
    selectedDefinitions: [definition],
    progress,
    loading: false,
    loadError: null,
    fieldErrors: {},
    status: null,
    saving: false,
    creatingYear: false,
    editingYearId: null,
    reopeningYearId: null,
    confirmingArchiveId: null,
    editingDefinitionId: null,
    confirmingDeleteDefinitionId: null,
    addingCustom: false,
    importText: '',
    importOpen: false,
  };
}

function activitiesView(): ActivitiesView {
  return {
    years: [year],
    plans: [plan],
    definitions: [definition],
    activities: [main, sub],
    selectedYear: year,
    selectedPlan: plan,
    selectedActivityId: main.id,
    selectedActivity: main,
    sessions: [mainSession, subSession],
    expenseCategories: [expenseCategory],
    transactions,
    editingSessionId: null,
    sessionActivityId: null,
    financeActivityId: null,
    financeDirection: null,
    loading: false,
    loadError: null,
    fieldErrors: {},
    status: null,
    saving: false,
    creatingActivity: false,
    editingActivityId: null,
    confirmingDeleteActivityId: null,
    archivingActivityId: null,
    pendingDeleteSessionId: null,
  };
}

function studentsView(): StudentsView {
  return {
    years: [year],
    selectedYear: year,
    rows: [
      { student: studentA, enrollment: enrollmentA },
      { student: studentB, enrollment: enrollmentB },
    ],
    enrollments: [enrollmentA, enrollmentB],
    loading: false,
    loadError: null,
    saving: false,
    fieldErrors: {},
    status: null,
    creatingStudent: false,
    editingStudentId: null,
    reportStudentId: null,
    studentReport: null,
    reportLanguage: 'en',
    completingBatchLabel: null,
    importOpen: false,
    importFileName: '',
    importHeaders: [],
    importMapping: emptyStudentImportMapping(),
    importPreview: null,
    importError: null,
    importDefaults: { batchLabel: '', grade: '', stream: '' },
  };
}

function financeView(): FinanceView {
  const statement = buildFinancialStatement({
    transactions,
    activities: [main, sub],
    filters: emptyFinancialFilters(),
  });
  return {
    years: [year],
    selectedYear: year,
    plan,
    activities: [main, sub],
    mainActivities: [main],
    expenseCategories: [expenseCategory],
    activeExpenseCategories: [expenseCategory],
    transactions,
    filters: emptyFinancialFilters(),
    appliedFilters: describeFinancialFilters({
      yearLabel: year.label,
      filters: emptyFinancialFilters(),
      activityName: null,
    }),
    statement,
    tab: 'statement',
    fundraiserReport: buildFundraiserReport({
      mainActivity: main,
      activities: [main, sub],
      sessions: [mainSession, subSession],
      attendance,
      transactions,
      detail: fundraiserDetail,
    }),
    fundraiserActivityOptions: [main],
    selectedFundraiserActivityId: main.id,
    loading: false,
    loadError: null,
    saving: false,
    fieldErrors: {},
    status: null,
    creatingTransaction: false,
    correctingTransactionId: null,
    creatingExpenseCategory: false,
    editingExpenseCategoryId: null,
  };
}

function allTables(document: ExportDocument) {
  return document.sheets.flatMap((sheet) => sheet.tables);
}

function table(document: ExportDocument, title: string) {
  const found = allTables(document).find((entry) => entry.title === title);
  if (!found) throw new Error(`Missing table: ${title}`);
  return found;
}

function assertBaseHeader(document: ExportDocument): void {
  expect(document.schoolName).toBe(profile.schoolName);
  expect(document.nssUnitNumber).toBe(profile.nssUnitNumber);
  expect(document.programmeOfficerName).toBe(profile.programmeOfficerName);
  expect(document.filters.some((filter) => filter.label === 'Academic year')).toBe(true);
}

describe('annual progress export', () => {
  const document = buildAnnualProgressExport(actionPlanView(), context);

  it('matches the shared plan progress calculator', () => {
    expect(document).not.toBeNull();
    assertBaseHeader(document!);
    const rows = table(document!, 'Progress by activity type').rows;
    const orientation = rows.find((row) => row.cells.type === 'Orientation');
    expect(orientation?.cells.completedMinutes).toBe(progress.typeCompleted.orientation);
    expect(orientation?.cells.meetingHours).toBe(
      minutesToHoursValue(progress.typeMeetingCompleted.orientation),
    );
    const community = rows.find((row) => row.cells.type === 'Community Service');
    expect(community?.cells.completedMinutes).toBe(
      progress.typeCompleted.community_service,
    );
  });

  it('prints the double-count and separation rules', () => {
    const text = JSON.stringify(document);
    expect(text).toContain('never deduplicated');
    expect(text).toContain('never added together');
    expect(text).not.toContain('combined volunteer');
  });
});

describe('activity register export', () => {
  it('includes both hierarchy levels and reconciles session minutes', () => {
    const document = buildActivityRegisterExport(activitiesView(), context);
    expect(document).not.toBeNull();
    assertBaseHeader(document!);
    const sessions = table(document!, 'Sessions');
    expect(sessions.rows).toHaveLength(2);
    expect(sessions.columns.map((column) => column.key)).toEqual([
      'date',
      'activity',
      'session',
      'description',
      'hours',
    ]);
    expect(sessions.totals?.cells.hours).toBe(3);
    const activities = table(document!, 'Activities and subactivities');
    expect(activities.rows.map((row) => row.cells.level)).toEqual([
      'Main activity',
      'Subactivity',
    ]);
    expect(activityNames(document!)).toContain('— Village Cleanup');
  });
});

function activityNames(document: ExportDocument): string[] {
  return table(document, 'Activities and subactivities').rows.map(
    (row) => String(row.cells.name),
  );
}

describe('student-wise attendance export', () => {
  it('matches the on-screen student totals with fixed columns', () => {
    const document = buildStudentHoursExport(reportsView(), context);
    expect(document).not.toBeNull();
    const summary = table(document!, 'Attendance and hours by student');
    expect(summary.columns.map((column) => column.key)).toEqual([
      'name',
      'enrollment',
      'batch',
      'grade',
      'stream',
      'activityHours',
      'activityPresent',
      'activityAbsent',
      'meetingHours',
      'meetingPresent',
      'meetingAbsent',
    ]);
    expect(summary.totals?.cells.activityHours).toBe(
      minutesToHoursValue(studentReport.totals.activityMinutes),
    );
    expect(summary.totals?.cells.meetingHours).toBe(
      minutesToHoursValue(studentReport.totals.meetingMinutes),
    );
    expect(summary.totals?.cells.activityPresent).toBe(
      studentReport.totals.activityPresentCount,
    );
    expect(summary.rows).toHaveLength(2);
    expect(document!.sheets).toHaveLength(1);
  });

  it('carries Malayalam Excel headings when Malayalam is requested', () => {
    const malayalam = buildStudentHoursExport(reportsView(), {
      ...context,
      language: 'ml',
    })!;
    const summary = table(malayalam, 'Attendance and hours by student');
    expect(malayalam.language).toBe('ml');
    expect(columnLabel(summary.columns[5]!, 'ml')).toBe('പ്രവർത്തന മണിക്കൂർ');
    expect(columnLabel(summary.columns[0]!, 'both')).toBe('Student / വിദ്യാർത്ഥി');
    // The stored English label is unchanged; renderers localise via labelMl.
    expect(summary.columns[5]!.label).toBe('Activity hours');
    // The workbook's first row is the Malayalam header row, with no other text rows.
    const sheets = buildWorkbookSheets(malayalam);
    const headerValues = (sheets[0]?.data[0] ?? []).map(
      (cell) => (cell as { value?: unknown } | null)?.value,
    );
    expect(headerValues[0]).toBe('വിദ്യാർത്ഥി');
    expect(headerValues[5]).toBe('പ്രവർത്തന മണിക്കൂർ');
    expect(JSON.stringify(sheets)).not.toContain('Government Higher Secondary School');
  });
});

describe('sessions and meetings exports', () => {
  it('sessions report has exactly Date, Activity, Activity Type, Session, Description, Hours', () => {
    const document = buildSessionAttendanceExport(reportsView(), context)!;
    expect(document.sheets).toHaveLength(1);
    const summary = table(document, 'Sessions');
    expect(summary.columns.map((column) => column.key)).toEqual([
      'date',
      'activity',
      'activityType',
      'session',
      'description',
      'hours',
    ]);
    expect(summary.columns[2]?.label).toBe('Activity type');
    expect(summary.columns[2]?.labelMl).toBe('പ്രവർത്തന തരം');
    expect(summary.rows).toHaveLength(2);
    expect(summary.rows.map((row) => row.cells.activity)).toEqual([
      'Community Outreach',
      'Village Cleanup',
    ]);
    expect(summary.rows.map((row) => row.cells.activityType)).toEqual([
      'Orientation',
      'Community Service',
    ]);
    expect(summary.totals?.cells.hours).toBe(3);
    expect(JSON.stringify(document)).not.toContain('Subactivity');
    expect(JSON.stringify(document)).not.toContain('Main event');
  });

  it('meetings report keeps counts with the meeting hours', () => {
    const document = buildMeetingAttendanceExport(reportsView(), context)!;
    const summary = table(document, 'Meetings');
    expect(summary.columns.map((column) => column.key)).toEqual([
      'date',
      'meeting',
      'description',
      'hours',
      'present',
      'absent',
      'unmarked',
    ]);
    expect(summary.totals?.cells.present).toBe(meetingReport.totals.present);
    expect(summary.totals?.cells.hours).toBe(1);
  });

  it('one student report lists their sessions and meetings with credited hours', () => {
    const detail = buildStudentReport(source, studentA.id)!;
    const document = buildStudentReportExport(
      { selectedYear: year, studentReport: detail },
      context,
    )!;
    const sessions = table(document, 'Sessions');
    expect(sessions.rows.map((row) => row.cells.status)).toEqual([
      'Unmarked',
      'Present',
    ]);
    expect(sessions.rows.map((row) => row.cells.hours)).toEqual([0, 2]);
    expect(sessions.totals?.cells.hours).toBe(2);
    const meetings = table(document, 'Meetings');
    expect(meetings.rows.map((row) => row.cells.hours)).toEqual([1]);
    expect(meetings.totals?.cells.hours).toBe(1);
  });
});

describe('student register export', () => {
  it('lists enrolled students and omits sensitive fields', () => {
    const document = buildStudentRegisterExport(studentsView(), context)!;
    const register = table(document, 'Students enrolled in this academic year');
    expect(register.rows).toHaveLength(2);
    expect(register.totals?.cells.name).toBe('2 students');
    const text = JSON.stringify(document);
    expect(text).not.toContain('9999999999');
    expect(text).not.toContain('2008-01-15');
    expect(text).toContain('deliberately omitted');
  });
});

describe('financial statement export', () => {
  const view = financeView();
  const document = buildFinancialStatementExport(view, context)!;

  it('matches incoming, outgoing and net recorded flow', () => {
    assertBaseHeader(document);
    const totals = table(document, 'Recorded totals');
    expect(totals.rows.find((row) => row.cells.metric === 'Incoming')?.cells.value).toBe(
      view.statement.totals.incomingPaise,
    );
    expect(
      totals.rows.find((row) => row.cells.metric === 'Outgoing')?.cells.value,
    ).toBe(view.statement.totals.outgoingPaise);
    expect(
      totals.rows.find((row) => row.cells.metric === 'Net recorded flow')?.cells.value,
    ).toBe(view.statement.totals.netFlowPaise);
    expect(paiseToRupeesValue(view.statement.totals.netFlowPaise)).toBe(4876.55);
  });

  it('never presents the difference as an authoritative bank balance', () => {
    const text = JSON.stringify(document);
    expect(text).toContain('Net recorded flow');
    expect(text).toContain('not a bank balance');
    expect(text).not.toContain('Opening balance');
    expect(text).not.toContain('Closing balance');
  });

  it('includes correction state and entry totals', () => {
    const entries = table(document, 'Itemized entries');
    expect(entries.columns.map((column) => column.key)).toEqual([
      'date',
      'direction',
      'activity',
      'funding',
      'expense',
      'description',
      'amount',
      'reference',
      'paymentMode',
      'state',
    ]);
    expect(entries.rows).toHaveLength(2);
    expect(entries.totals?.cells.amount).toBe(512_345);
    expect(entries.rows.map((row) => row.cells.state)).toEqual(['Posted', 'Posted']);
  });
});

describe('fundraiser export', () => {
  it('uses only linked ledger income and keeps optional figures descriptive', () => {
    const view = financeView();
    const document = buildFundraiserExport(view, context)!;
    const linked = table(document, 'Linked ledger entries');
    expect(linked.rows).toHaveLength(2);
    expect(linked.totals?.cells.amount).toBe(512_345);
    const detailsRows = table(document, 'Fundraiser details').rows;
    expect(detailsRows.find((row) => row.cells.metric === 'Coupons sold')?.cells.value).toBe(8);
    expect(JSON.stringify(document)).toContain('never counted as a second income source');
  });

  it('shows optional blanks honestly', () => {
    const view = financeView();
    view.fundraiserReport = {
      ...view.fundraiserReport!,
      detail: {
        ...view.fundraiserReport!.detail!,
        couponsIssued: null,
        ticketPricePaise: null,
        collectionAmountPaise: null,
      },
      expectedPaise: null,
    };
    const document = buildFundraiserExport(view, context)!;
    const rows = table(document, 'Fundraiser details').rows;
    expect(rows.find((row) => row.cells.metric === 'Coupons issued')?.cells.value).toBe(
      'Not recorded',
    );
    expect(rows.find((row) => row.cells.metric === 'Ticket price')?.cells.value).toBe(
      'Not recorded',
    );
  });
});

describe('spreadsheet worksheet generation', () => {
  const documents: ExportDocument[] = [
    buildAnnualProgressExport(actionPlanView(), context)!,
    buildActivityRegisterExport(activitiesView(), context)!,
    buildStudentHoursExport(reportsView(), context)!,
    buildSessionAttendanceExport(reportsView(), context)!,
    buildMeetingAttendanceExport(reportsView(), context)!,
    buildStudentRegisterExport(studentsView(), context)!,
    buildFinancialStatementExport(financeView(), context)!,
    buildFundraiserExport(financeView(), context)!,
  ];

  it('uses valid worksheet names and real numeric cells', () => {
    for (const document of documents) {
      const sheets = buildWorkbookSheets(document);
      expect(sheets.length).toBeGreaterThan(0);
      for (const sheet of sheets) {
        expect(sheet.sheet).toBeTruthy();
        expect(String(sheet.sheet).length).toBeLessThanOrEqual(31);
        expect(String(sheet.sheet)).not.toMatch(/[[\]:*?/\\]/);
        expect(sheet.stickyRowsCount).toBe(1);
      }
      const text = JSON.stringify(sheets);
      // Excel contains only data and headers: no school header or filter text.
      expect(text).not.toContain(document.schoolName);
      expect(text).not.toContain('Filters:');
      // Row 1 is the header row: its first cell is the first column label.
      const firstCell = sheets[0]?.data[0]?.[0] as { value?: unknown } | null;
      expect(firstCell?.value).toBe(document.sheets[0]?.tables[0]?.columns[0]?.label);
    }
  });

  it('keeps money and hours numeric rather than images or strings', () => {
    const document = buildFinancialStatementExport(financeView(), context)!;
    const sheets = buildWorkbookSheets(document);
    const flat = JSON.stringify(sheets);
    // 500000 paise is stored as the numeric rupee value 5000, never text.
    expect(flat).toContain('"value":5000,"format":"#,##0.00"');
    expect(flat).toContain('"value":123.45,"format":"#,##0.00"');
    expect(flat).not.toContain('"value":"5000"');
    expect(flat).toContain('"format":"0"');
    expect(flat).toContain('"format":"dd-mmm-yyyy"');
  });

  it('sanitizes long or reserved worksheet names', () => {
    expect(sanitizeSheetName('A/B:C*D?E[F]G\\H')).toBe('A B C D E F G H');
    expect(sanitizeSheetName('x'.repeat(60))).toHaveLength(31);
  });

  it('produces a deterministic, filesystem-safe file name', () => {
    const document = buildStudentHoursExport(reportsView(), context)!;
    expect(exportFileName(document, 'pdf')).toBe(
      'nss-student-attendance-2026-27-2026-12-09.pdf',
    );
    expect(exportFileName(document, 'xlsx')).toMatch(/\.xlsx$/);
  });

  it('formats PDF text with ASCII-safe money and dates', () => {
    expect(formatExportValue(512_345, 'paise')).toBe('Rs 5,123.45');
    expect(formatExportValue(-12_345, 'paise')).toBe('-Rs 123.45');
    expect(formatExportValue('2026-09-10', 'date')).toBe('10 Sep 2026');
    expect(formatExportValue('not-a-date', 'date')).toBe('not-a-date');
    expect(formatExportDate('2026-01-05')).toBe('05 Jan 2026');
  });
});

describe('binary renderers', () => {
  it('renders a real PDF document with a header and page footer text', async () => {
    const document = buildAnnualProgressExport(actionPlanView(), context)!;
    const blob = await renderPdf(document);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1_000);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.slice(0, 5)).toBe('%PDF-');
    // Structured PDF page objects prove a real document rather than a text stub.
    expect(text).toContain('/Type /Page');
    expect(text).toContain('%%EOF');
  });

  it('renders a real XLSX archive with the workbook parts', async () => {
    const document = buildFinancialStatementExport(financeView(), context)!;
    const blob = await renderXlsx(document);
    expect(blob.size).toBeGreaterThan(1_000);
    // An .xlsx file is a ZIP archive; the local file header begins with PK.
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 1)).toBe('PK');
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('xl/worksheets/sheet1.xml');
    expect(text).toContain('xl/workbook.xml');
  });
});

describe('Malayalam PDF text detection', () => {
  it('flags Malayalam and the rupee sign but not WinAnsi punctuation', () => {
    expect(needsRasterText('പ്രവർത്തനം')).toBe(true);
    expect(needsRasterText('₹5,000.00')).toBe(true);
    expect(needsRasterText('Community Service')).toBe(false);
    expect(needsRasterText('— Village Cleanup · 2 h')).toBe(false);
  });

  it('detects raster need from the requested export language and data', () => {
    const english = buildSessionAttendanceExport(reportsView(), context)!;
    expect(documentNeedsRaster(english)).toBe(false);
    const malayalam = buildSessionAttendanceExport(reportsView(), {
      ...context,
      language: 'both',
    })!;
    expect(documentNeedsRaster(malayalam)).toBe(true);
    // The totals label follows the same language choice in both formats.
    expect(table(malayalam, 'Sessions').totals?.cells.date).toBe(
      'Totals / ആകെത്തുക',
    );
    const malayalamOnly = buildSessionAttendanceExport(reportsView(), {
      ...context,
      language: 'ml',
    })!;
    expect(table(malayalamOnly, 'Sessions').totals?.cells.date).toBe('ആകെത്തുക');
  });

  it('fails loudly instead of garbling Malayalam when no browser canvas exists', async () => {
    // Vitest runs in Node: there is no document/canvas, so a Malayalam PDF
    // must reject (the app shell shows the failure) rather than emit broken
    // glyphs. The browser path is covered by the Playwright e2e export.
    const malayalam = buildSessionAttendanceExport(reportsView(), {
      ...context,
      language: 'ml',
    })!;
    await expect(renderPdf(malayalam)).rejects.toThrow(/Malayalam/);
  });
});

describe('activity register sessions detail', () => {
  it('carries session descriptions in the Session column', () => {
    const describedSession: ActivitySession = {
      ...subSession,
      description: 'Cleared the canal bank',
    };
    const view = activitiesView();
    const document = buildActivityRegisterExport(
      { ...view, sessions: [mainSession, describedSession] },
      context,
    )!;
    const sessions = table(document, 'Sessions');
    expect(sessions.columns.map((column) => column.key)).toContain('session');
    expect(sessions.rows.map((row) => row.cells.session)).toContain(
      'Cleared the canal bank',
    );
  });

  it('keeps an orphan activity whose parent is missing in the register', () => {
    const orphan: Activity = {
      ...sub,
      id: 'activity-orphan',
      parentActivityId: 'activity-deleted-parent',
      name: 'Orphaned Cleanup',
    };
    const view = activitiesView();
    const document = buildActivityRegisterExport(
      { ...view, activities: [main, orphan] },
      context,
    )!;
    expect(activityNames(document)).toContain('Orphaned Cleanup');
  });
});
