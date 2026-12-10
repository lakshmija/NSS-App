import type {
  ActionPlanRepository,
} from '../../data/action-plan-repository';
import type { ActivityRepository } from '../../data/activity-repository';
import type { AttendanceRepository } from '../../data/attendance-repository';
import type { StudentRepository } from '../../data/student-repository';
import {
  ACTIVITY_TYPES,
  type AcademicYear,
  type ActionPlan,
  type ActivityType,
} from '../../domain/action-plan';
import type { Activity, ActivitySession } from '../../domain/activity';
import type {
  ActivityAttendance,
  Meeting,
  MeetingAttendance,
} from '../../domain/attendance';
import type { Student, StudentEnrollment } from '../../domain/student';
import {
  buildMeetingAttendanceReport,
  buildReportRoster,
  buildSessionAttendanceReport,
  buildStudentHoursReport,
  describeReportFilters,
  emptyReportFilters,
  type AppliedReportFilter,
  type ReportFilters,
  type ReportSource,
  type RosterEntry,
  type StudentHoursReport,
} from '../../domain/student-hours';
import type {
  ReportSection,
  ReportsTab,
  ReportsView,
} from './reports-page';
import { DEFAULT_REPORT_SECTIONS } from './reports-page';

interface ReportsControllerCallbacks {
  onChange: () => void;
}

export type ReportFilterKey =
  | 'fromDate'
  | 'toDate'
  | 'activityType'
  | 'mainActivityId'
  | 'studentId'
  | 'stream';

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Reports could not be read from this device. IndexedDB may be unavailable.';
}

function isActivityType(value: string): value is ActivityType {
  return (ACTIVITY_TYPES as readonly string[]).includes(value);
}

/**
 * Owns the Reports screen. All totals come from the shared pure projections in
 * `src/domain/student-hours`; this controller only loads records and holds the
 * explicit filters.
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

  private selectedYearId: string | null = null;
  private filters: ReportFilters = emptyReportFilters();
  private tab: ReportsTab = 'students';
  private sections: ReportSection[] = [...DEFAULT_REPORT_SECTIONS];

  private loading = false;
  private loadError: string | null = null;

  constructor(
    private readonly planRepository: ActionPlanRepository,
    private readonly activityRepository: ActivityRepository,
    private readonly studentRepository: StudentRepository,
    private readonly attendanceRepository: AttendanceRepository,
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

  view(): ReportsView {
    const selectedYear = this.selectedYear;
    const plan = selectedYear
      ? this.plans.find((item) => item.academicYearId === selectedYear.id) ?? null
      : null;
    const filterErrors = this.validateFilters();

    if (!selectedYear) {
      const empty = {
        rows: [],
        totals: {
          activityMinutes: 0,
          activityPresentCount: 0,
          activityAbsentCount: 0,
          meetingMinutes: 0,
          meetingPresentCount: 0,
          meetingAbsentCount: 0,
        },
      } satisfies StudentHoursReport;
      return {
        years: this.years,
        selectedYear: null,
        plan: null,
        filters: this.filters,
        filterErrors,
        appliedFilters: [],
        mainActivities: [],
        roster: [],
        streams: [],
        tab: this.tab,
        sections: this.sections,
        studentReport: empty,
        sessionReport: { rows: [], totals: { present: 0, absent: 0, unmarked: 0 } },
        meetingReport: { rows: [], totals: { present: 0, absent: 0, unmarked: 0 } },
        loading: this.loading,
        loadError: this.loadError,
      };
    }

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
    const mainActivities = yearActivities
      .filter((activity) => activity.parentActivityId === null)
      .slice()
      .sort((left, right) => left.sortOrder - right.sortOrder);

    const roster = buildReportRoster({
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
    });

    const normalized = this.normalizedFilters(mainActivities, roster);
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
      filters: normalized,
    };

    const mainActivity = normalized.mainActivityId
      ? mainActivities.find(
          (activity) => activity.id === normalized.mainActivityId,
        ) ?? null
      : null;
    const student = normalized.studentId
      ? this.students.find((item) => item.id === normalized.studentId) ?? null
      : null;

    const appliedFilters: AppliedReportFilter[] = describeReportFilters({
      yearLabel: selectedYear.label,
      filters: normalized,
      mainActivityName: mainActivity?.name ?? null,
      studentName: student?.name ?? null,
    });

    return {
      years: this.years,
      selectedYear,
      plan,
      filters: normalized,
      filterErrors,
      appliedFilters,
      mainActivities,
      roster,
      streams: Array.from(
        new Set(
          yearEnrollments
            .map((enrollment) => enrollment.stream.trim())
            .filter((stream) => stream.length > 0),
        ),
      ).sort((left, right) => left.localeCompare(right)),
      tab: this.tab,
      sections: this.sections,
      studentReport: buildStudentHoursReport(source),
      sessionReport: buildSessionAttendanceReport(source),
      meetingReport: buildMeetingAttendanceReport(source),
      loading: this.loading,
      loadError: this.loadError,
    };
  }

  selectYear(yearId: string): void {
    if (!this.years.some((year) => year.id === yearId)) return;
    this.selectedYearId = yearId;
    this.filters = emptyReportFilters();
    this.emit();
  }

  setFilter(key: ReportFilterKey, value: string): void {
    const trimmed = value.trim();
    if (key === 'activityType') {
      this.filters = {
        ...this.filters,
        activityType: trimmed && isActivityType(trimmed) ? trimmed : null,
      };
    } else {
      this.filters = {
        ...this.filters,
        [key]: trimmed || null,
      };
    }
    this.emit();
  }

  clearFilters(): void {
    this.filters = emptyReportFilters();
    this.emit();
  }

  selectTab(tab: ReportsTab): void {
    this.tab = tab;
    this.emit();
  }

  setSection(section: ReportSection, included: boolean): void {
    if (included) {
      if (!this.sections.includes(section)) {
        this.sections = [...this.sections, section];
      }
    } else {
      this.sections = this.sections.filter((item) => item !== section);
    }
    this.emit();
  }

  selectedSections(): readonly ReportSection[] {
    return this.sections;
  }

  handleAction(action: string): void {
    switch (action) {
      case 'tab-students':
        this.selectTab('students');
        return;
      case 'tab-sessions':
        this.selectTab('sessions');
        return;
      case 'tab-meetings':
        this.selectTab('meetings');
        return;
      case 'clear-filters':
        this.clearFilters();
        return;
      default:
        return;
    }
  }

  private get selectedYear(): AcademicYear | null {
    return this.years.find((year) => year.id === this.selectedYearId) ?? null;
  }

  private validateFilters(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (
      this.filters.fromDate &&
      this.filters.toDate &&
      this.filters.fromDate > this.filters.toDate
    ) {
      errors.toDate = 'The end date must be on or after the start date.';
    }
    return errors;
  }

  /**
   * Drop filters that no longer resolve in the selected year so the report never
   * silently applies a stale unseen constraint.
   */
  private normalizedFilters(
    mainActivities: readonly Activity[],
    roster: readonly RosterEntry[],
  ): ReportFilters {
    const filters = { ...this.filters };
    if (
      filters.mainActivityId &&
      !mainActivities.some((activity) => activity.id === filters.mainActivityId)
    ) {
      filters.mainActivityId = null;
    }
    if (
      filters.studentId &&
      !roster.some((entry) => entry.student.id === filters.studentId)
    ) {
      filters.studentId = null;
    }
    return filters;
  }

  private async refresh(preferredYearId?: string): Promise<void> {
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

    const preferred =
      preferredYearId && years.some((year) => year.id === preferredYearId)
        ? preferredYearId
        : null;
    const current =
      this.selectedYearId &&
      years.some((year) => year.id === this.selectedYearId)
        ? this.selectedYearId
        : null;
    const active = years.find((year) => year.status === 'active');
    this.selectedYearId =
      preferred ?? current ?? active?.id ?? years[0]?.id ?? null;
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
