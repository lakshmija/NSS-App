import type {
  ActionPlanRepository,
} from '../../data/action-plan-repository';
import type { ActivityRepository } from '../../data/activity-repository';
import type { AttendanceRepository } from '../../data/attendance-repository';
import type { FinanceRepository } from '../../data/finance-repository';
import type { StudentRepository } from '../../data/student-repository';
import type { AcademicYear, ActionPlan } from '../../domain/action-plan';
import type { Activity, ActivitySession } from '../../domain/activity';
import type {
  ActivityAttendance,
  Meeting,
  MeetingAttendance,
} from '../../domain/attendance';
import {
  buildFinancialStatement,
  emptyFinancialFilters,
  type ExpenseCategory,
  type FinancialTransaction,
} from '../../domain/finance';
import type { Student, StudentEnrollment } from '../../domain/student';
import {
  DEFAULT_REPORT_LANGUAGE,
  isReportLanguage,
  type ReportLanguage,
} from '../../shared/report-language';
import {
  buildMeetingAttendanceReport,
  buildSessionAttendanceReport,
  buildStudentHoursReport,
  emptyReportFilters,
  type ReportSource,
} from '../../domain/student-hours';
import type { ReportsTab, ReportsView } from './reports-page';

interface ReportsControllerCallbacks {
  onChange: () => void;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Reports could not be read from this device. IndexedDB may be unavailable.';
}

const EMPTY_STUDENT_REPORT = {
  rows: [],
  totals: {
    activityMinutes: 0,
    activityPresentCount: 0,
    activityAbsentCount: 0,
    meetingMinutes: 0,
    meetingPresentCount: 0,
    meetingAbsentCount: 0,
  },
};

/**
 * Owns the Reports screen. There are no filters or options: every report is
 * the complete record of the current (active) academic year, in the chosen
 * language. All totals come from the shared pure projections.
 */
export class ReportsController {
  private years: AcademicYear[] = [];
  private plans: ActionPlan[] = [];
  private activities: Activity[] = [];
  private sessions: ActivitySession[] = [];
  private students: Student[] = [];
  private enrollments: StudentEnrollment[] = [];
  private attendance: ActivityAttendance[] = [];
  private meetings: Meeting[] = [];
  private meetingAttendance: MeetingAttendance[] = [];
  private expenseCategories: ExpenseCategory[] = [];
  private transactions: FinancialTransaction[] = [];

  private tab: ReportsTab = 'sessions';
  private language: ReportLanguage = DEFAULT_REPORT_LANGUAGE;

  private loading = false;
  private loadError: string | null = null;

  constructor(
    private readonly planRepository: ActionPlanRepository,
    private readonly activityRepository: ActivityRepository,
    private readonly studentRepository: StudentRepository,
    private readonly attendanceRepository: AttendanceRepository,
    private readonly financeRepository: FinanceRepository,
    private readonly callbacks: ReportsControllerCallbacks,
  ) {}

  async load(): Promise<void> {
    this.loading = true;
    this.loadError = null;
    this.emit();
    try {
      await this.refresh();
    } catch (error) {
      this.loadError = errorMessage(error);
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  /** The current academic year is the active one; reports never offer another. */
  private get currentYear(): AcademicYear | null {
    return this.years.find((year) => year.status === 'active') ?? null;
  }

  view(): ReportsView {
    const selectedYear = this.currentYear;
    const base: ReportsView = {
      selectedYear,
      language: this.language,
      tab: this.tab,
      studentReport: EMPTY_STUDENT_REPORT,
      sessionReport: { rows: [], totals: { present: 0, absent: 0, unmarked: 0 } },
      meetingReport: { rows: [], totals: { present: 0, absent: 0, unmarked: 0 } },
      activities: [],
      expenseCategories: this.expenseCategories,
      transactions: [],
      statement: null,
      loading: this.loading,
      loadError: this.loadError,
    };
    if (!selectedYear) return base;

    const plan =
      this.plans.find((item) => item.academicYearId === selectedYear.id) ?? null;
    const yearActivities = plan
      ? this.activities.filter((activity) => activity.actionPlanId === plan.id)
      : [];
    const yearSessions = this.sessions.filter((session) =>
      yearActivities.some((activity) => activity.id === session.activityId),
    );
    const yearMeetings = this.meetings.filter(
      (meeting) => meeting.academicYearId === selectedYear.id,
    );
    const yearEnrollments = this.enrollments.filter(
      (enrollment) => enrollment.academicYearId === selectedYear.id,
    );
    const yearTransactions = this.transactions.filter(
      (transaction) => transaction.academicYearId === selectedYear.id,
    );

    const source: ReportSource = {
      actionPlanId: plan?.id ?? null,
      academicYearId: selectedYear.id,
      activities: yearActivities,
      sessions: yearSessions,
      attendance: this.attendance,
      meetings: yearMeetings,
      meetingAttendance: this.meetingAttendance,
      students: this.students,
      enrollments: yearEnrollments,
      filters: emptyReportFilters(),
    };

    return {
      ...base,
      activities: yearActivities,
      transactions: yearTransactions,
      statement: buildFinancialStatement({
        transactions: yearTransactions,
        activities: yearActivities,
        filters: emptyFinancialFilters(),
      }),
      studentReport: buildStudentHoursReport(source),
      sessionReport: buildSessionAttendanceReport(source),
      meetingReport: buildMeetingAttendanceReport(source),
    };
  }

  setLanguage(language: string): void {
    if (!isReportLanguage(language)) return;
    this.language = language;
    this.emit();
  }

  languageValue(): ReportLanguage {
    return this.language;
  }

  selectTab(tab: ReportsTab): void {
    this.tab = tab;
    this.emit();
  }

  handleAction(action: string): void {
    switch (action) {
      case 'tab-sessions':
        this.selectTab('sessions');
        return;
      case 'tab-attendance':
        this.selectTab('attendance');
        return;
      case 'tab-meetings':
        this.selectTab('meetings');
        return;
      case 'tab-finance':
        this.selectTab('finance');
        return;
      default:
        return;
    }
  }

  private async refresh(): Promise<void> {
    const [
      years,
      plans,
      activities,
      sessions,
      students,
      enrollments,
      attendance,
      meetings,
      meetingAttendance,
      expenseCategories,
      transactions,
    ] = await Promise.all([
      this.planRepository.listAcademicYears(),
      this.planRepository.listActionPlans(),
      this.activityRepository.listActivities(),
      this.activityRepository.listSessions(),
      this.studentRepository.listStudents(),
      this.studentRepository.listEnrollments(),
      this.attendanceRepository.listActivityAttendance(),
      this.attendanceRepository.listMeetings(),
      this.attendanceRepository.listMeetingAttendance(),
      this.financeRepository.listExpenseCategories(),
      this.financeRepository.listTransactions(),
    ]);

    this.years = years;
    this.plans = plans;
    this.activities = activities;
    this.sessions = sessions;
    this.students = students;
    this.enrollments = enrollments;
    this.attendance = attendance;
    this.meetings = meetings;
    this.meetingAttendance = meetingAttendance;
    this.expenseCategories = expenseCategories;
    this.transactions = transactions;
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
