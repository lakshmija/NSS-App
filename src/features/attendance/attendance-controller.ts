import {
  ActionPlanRepositoryError,
  type ActionPlanRepository,
} from '../../data/action-plan-repository';
import {
  AttendanceRepositoryError,
  type AttendanceRepository,
} from '../../data/attendance-repository';
import type { ActivityRepository } from '../../data/activity-repository';
import {
  StudentRepositoryError,
  type StudentRepository,
} from '../../data/student-repository';
import { meetingInputSchema } from '../../data/schemas';
import type { Activity, ActivitySession } from '../../domain/activity';
import type { AcademicYear } from '../../domain/action-plan';
import {
  compareMeetings,
  type ActivityAttendance,
  type AttendanceStatus,
  type Meeting,
  type MeetingAttendance,
} from '../../domain/attendance';
import { compareStudents, type Student } from '../../domain/student';
import { parseHoursInput } from '../../shared/duration';
import { readFormField } from '../../shared/form';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';
import type {
  AttendanceRosterRow,
  AttendanceView,
} from './attendance-page';

interface AttendanceControllerCallbacks {
  onChange: () => void;
}

function fieldErrorsFrom(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && errors[key] === undefined) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

function errorMessage(error: unknown): string {
  if (error instanceof AttendanceRepositoryError) return error.message;
  if (error instanceof StudentRepositoryError) return error.message;
  if (error instanceof ActionPlanRepositoryError) return error.message;
  return 'The attendance change was not saved. IndexedDB may be unavailable or out of space, so nothing was changed.';
}

/**
 * Owns the Attendance screen: subactivity-session attendance and the separate
 * regular-meeting register. Activity attendance rows are always keyed by
 * session; main activities are never offered.
 */
export class AttendanceController {
  private years: AcademicYear[] = [];
  private plans: Awaited<ReturnType<ActionPlanRepository['listActionPlans']>> = [];
  private activities: Activity[] = [];
  private sessions: ActivitySession[] = [];
  private students: Student[] = [];
  private enrollments: Awaited<
    ReturnType<StudentRepository['listEnrollments']>
  > = [];
  private activityAttendance: ActivityAttendance[] = [];
  private meetings: Meeting[] = [];
  private meetingAttendance: MeetingAttendance[] = [];
  private selectedYearId: string | null = null;
  private selectedSubActivityId: string | null = null;
  private selectedSessionId: string | null = null;

  private tab: 'sessions' | 'meetings' = 'sessions';
  private loading = false;
  private loadError: string | null = null;
  private saving = false;
  private fieldErrors: Record<string, string> = {};
  private status: PlanStatusMessage | null = null;
  private creatingMeeting = false;
  private editingMeetingId: string | null = null;
  private confirmingDeleteMeetingId: string | null = null;

  constructor(
    private readonly planRepository: ActionPlanRepository,
    private readonly activityRepository: ActivityRepository,
    private readonly studentRepository: StudentRepository,
    private readonly repository: AttendanceRepository,
    private readonly callbacks: AttendanceControllerCallbacks,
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

  view(): AttendanceView {
    const selectedYear = this.selectedYear;
    const plan = selectedYear
      ? this.plans.find((item) => item.academicYearId === selectedYear.id) ?? null
      : null;
    const activities = plan
      ? this.activities.filter((activity) => activity.actionPlanId === plan.id)
      : [];
    const subActivities = activities
      .slice()
      .sort((left, right) => left.sortOrder - right.sortOrder);
    const selectedSubActivity =
      subActivities.find(
        (activity) => activity.id === this.selectedSubActivityId,
      ) ?? subActivities[0] ?? null;
    const sessionList = selectedSubActivity
      ? this.sessions
          .filter((session) => session.activityId === selectedSubActivity.id)
          .slice()
          .sort((left, right) => left.date.localeCompare(right.date))
      : [];
    const selectedSession =
      sessionList.find((session) => session.id === this.selectedSessionId) ??
      sessionList[sessionList.length - 1] ??
      null;

    const yearEnrollments = selectedYear
      ? this.enrollments.filter(
          (enrollment) => enrollment.academicYearId === selectedYear.id,
        )
      : [];
    const enrollmentByStudent = new Map(
      yearEnrollments.map((enrollment) => [enrollment.studentId, enrollment]),
    );
    const roster: AttendanceRosterRow[] = this.students
      .filter((student) => enrollmentByStudent.has(student.id))
      .slice()
      .sort(compareStudents)
      .map((student) => ({
        student,
        enrollment: enrollmentByStudent.get(student.id)!,
      }));

    const activityAttendance = selectedSession
      ? this.activityAttendance.filter(
          (row) => row.sessionId === selectedSession.id,
        )
      : [];
    const yearMeetings = selectedYear
      ? this.meetings
          .filter((meeting) => meeting.academicYearId === selectedYear.id)
          .slice()
          .sort(compareMeetings)
      : [];

    return {
      years: this.years,
      selectedYear,
      plan,
      activities,
      subActivities,
      sessions: sessionList,
      selectedSubActivity,
      selectedSession,
      roster,
      activityAttendance,
      meetings: yearMeetings,
      meetingAttendance: this.meetingAttendance,
      tab: this.tab,
      loading: this.loading,
      loadError: this.loadError,
      saving: this.saving,
      fieldErrors: this.fieldErrors,
      status: this.status,
      creatingMeeting: this.creatingMeeting,
      editingMeetingId: this.editingMeetingId,
      confirmingDeleteMeetingId: this.confirmingDeleteMeetingId,
    };
  }

  selectYear(yearId: string): void {
    if (!this.years.some((year) => year.id === yearId)) return;
    this.selectedYearId = yearId;
    this.selectedSubActivityId = null;
    this.selectedSessionId = null;
    this.clearTransient();
    this.syncSelections();
    this.emit();
  }

  selectSubActivity(activityId: string): void {
    this.selectedSubActivityId = activityId;
    const session = this.sessions
      .filter((item) => item.activityId === activityId)
      .slice()
      .sort((left, right) => left.date.localeCompare(right.date))
      .at(-1);
    this.selectedSessionId = session?.id ?? null;
    this.clearMessages();
    this.emit();
  }

  selectSession(sessionId: string): void {
    this.selectedSessionId = sessionId;
    this.clearMessages();
    this.emit();
  }

  /** Jump straight to one session from the Activities screen. */
  openSession(sessionId: string): void {
    const session = this.sessions.find((item) => item.id === sessionId);
    if (!session) return;
    this.selectedSubActivityId = session.activityId;
    this.selectedSessionId = session.id;
    this.tab = 'sessions';
    this.clearMessages();
    this.emit();
  }

  selectTab(tab: 'sessions' | 'meetings'): void {
    this.tab = tab;
    this.clearMessages();
    this.emit();
  }

  handleAction(action: string, dataset: DOMStringMap): void {
    const studentId = dataset.studentId ?? null;
    const sessionId = dataset.sessionId ?? this.view().selectedSession?.id ?? null;
    const meetingId = dataset.meetingId ?? null;
    const status = dataset.status;

    switch (action) {
      case 'tab-sessions':
        this.selectTab('sessions');
        return;
      case 'tab-meetings':
        this.selectTab('meetings');
        return;
      case 'start-add-meeting':
        this.creatingMeeting = true;
        this.editingMeetingId = null;
        this.clearMessages();
        break;
      case 'cancel-add-meeting':
        this.creatingMeeting = false;
        this.clearMessages();
        break;
      case 'start-edit-meeting':
        this.editingMeetingId = meetingId;
        this.creatingMeeting = false;
        this.clearMessages();
        break;
      case 'cancel-edit-meeting':
        this.editingMeetingId = null;
        this.clearMessages();
        break;
      case 'start-delete-meeting':
        this.confirmingDeleteMeetingId = meetingId;
        this.clearMessages();
        break;
      case 'cancel-delete-meeting':
        this.confirmingDeleteMeetingId = null;
        this.clearMessages();
        break;
      case 'confirm-delete-meeting':
        if (meetingId) void this.deleteMeeting(meetingId);
        return;
      case 'mark-activity':
        if (studentId && sessionId && (status === 'present' || status === 'absent')) {
          void this.markActivityAttendance(sessionId, studentId, status);
        }
        return;
      case 'clear-activity':
        if (studentId && sessionId) {
          void this.clearActivityAttendance(sessionId, studentId);
        }
        return;
      case 'clear-session':
        if (sessionId) void this.clearSessionAttendance(sessionId);
        return;
      case 'mark-meeting':
        if (
          studentId &&
          meetingId &&
          (status === 'present' || status === 'absent')
        ) {
          void this.markMeetingAttendance(meetingId, studentId, status);
        }
        return;
      case 'clear-meeting':
        if (studentId && meetingId) {
          void this.clearMeetingAttendance(meetingId, studentId);
        }
        return;
      default:
        return;
    }
    this.emit();
  }

  async submit(formName: string, form: HTMLFormElement): Promise<void> {
    if (formName !== 'meeting' || this.saving) return;
    await this.saveMeeting(form);
  }

  private get selectedYear(): AcademicYear | null {
    return this.years.find((year) => year.id === this.selectedYearId) ?? null;
  }

  private async refresh(preferredYearId?: string): Promise<void> {
    const [
      years,
      plans,
      activities,
      sessions,
      students,
      enrollments,
      activityAttendance,
      meetings,
      meetingAttendance,
    ] = await Promise.all([
      this.planRepository.listAcademicYears(),
      this.planRepository.listActionPlans(),
      this.activityRepository.listActivities(),
      this.activityRepository.listSessions(),
      this.studentRepository.listStudents(),
      this.studentRepository.listEnrollments(),
      this.repository.listActivityAttendance(),
      this.repository.listMeetings(),
      this.repository.listMeetingAttendance(),
    ]);
    this.years = years;
    this.plans = plans;
    this.activities = activities;
    this.sessions = sessions;
    this.students = students;
    this.enrollments = enrollments;
    this.activityAttendance = activityAttendance;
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
    this.syncSelections();
  }

  private syncSelections(): void {
    const view = this.view();
    this.selectedSubActivityId = view.selectedSubActivity?.id ?? null;
    this.selectedSessionId = view.selectedSession?.id ?? null;
  }

  private async markActivityAttendance(
    sessionId: string,
    studentId: string,
    status: AttendanceStatus,
  ): Promise<void> {
    this.saving = true;
    this.emit();
    try {
      await this.repository.setActivityAttendance({ sessionId, studentId, status });
      this.activityAttendance = [
        ...this.activityAttendance.filter(
          (row) => !(row.sessionId === sessionId && row.studentId === studentId),
        ),
        ...(await this.repository.listActivityAttendance(sessionId)),
      ];
      this.status = {
        tone: 'success',
        message: 'Activity attendance saved for this session only.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async clearActivityAttendance(
    sessionId: string,
    studentId: string,
  ): Promise<void> {
    this.saving = true;
    this.emit();
    try {
      await this.repository.clearActivityAttendance(sessionId, studentId);
      this.activityAttendance = await this.repository.listActivityAttendance(
        sessionId,
      );
      this.status = { tone: 'info', message: 'Attendance row cleared.' };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async clearSessionAttendance(sessionId: string): Promise<void> {
    this.saving = true;
    this.emit();
    try {
      await this.repository.clearSessionAttendance(sessionId);
      this.activityAttendance = await this.repository.listActivityAttendance(
        sessionId,
      );
      this.status = {
        tone: 'info',
        message: 'All attendance for this session was cleared. Activity hours are unchanged.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async markMeetingAttendance(
    meetingId: string,
    studentId: string,
    status: AttendanceStatus,
  ): Promise<void> {
    this.saving = true;
    this.emit();
    try {
      await this.repository.setMeetingAttendance({
        meetingId,
        studentId,
        status,
      });
      this.meetingAttendance = [
        ...this.meetingAttendance.filter(
          (row) => !(row.meetingId === meetingId && row.studentId === studentId),
        ),
        ...(await this.repository.listMeetingAttendance(meetingId)),
      ];
      this.status = {
        tone: 'success',
        message: 'Meeting attendance saved separately from activity attendance.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async clearMeetingAttendance(
    meetingId: string,
    studentId: string,
  ): Promise<void> {
    this.saving = true;
    this.emit();
    try {
      await this.repository.clearMeetingAttendance(meetingId, studentId);
      this.meetingAttendance =
        await this.repository.listMeetingAttendance(meetingId);
      this.status = { tone: 'info', message: 'Meeting attendance row cleared.' };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async saveMeeting(form: HTMLFormElement): Promise<void> {
    const year = this.selectedYear;
    if (!year) {
      this.status = {
        tone: 'error',
        message: 'Choose an academic year before recording a meeting.',
      };
      this.emit();
      return;
    }
    if (year.status !== 'active') {
      this.status = {
        tone: 'error',
        message: 'Archived years are read-only. Reopen the year for correction first.',
      };
      this.emit();
      return;
    }

    const meetingId = form.dataset.meetingId ?? null;
    const durationText = readFormField(form, 'durationHours').trim();
    let durationMinutes: number | null = null;
    if (durationText) {
      durationMinutes = parseHoursInput(durationText);
      if (durationMinutes === null) {
        this.fieldErrors = {
          durationHours:
            'Enter a non-negative decimal number of hours with up to two decimals, or leave blank.',
        };
        this.status = {
          tone: 'error',
          message: 'Check the highlighted meeting fields and try again.',
        };
        this.emit();
        return;
      }
    }
    const contributes =
      form.querySelector<HTMLInputElement>('[name="contributesToPlan"]')
        ?.checked ?? false;
    const awards =
      form.querySelector<HTMLInputElement>('[name="awardsStudentHours"]')
        ?.checked ?? false;

    const parsed = meetingInputSchema.safeParse({
      academicYearId: year.id,
      date: readFormField(form, 'meetingDate'),
      title: readFormField(form, 'meetingTitle'),
      description: readFormField(form, 'meetingDescription'),
      durationMinutes,
      linkedActivityId: readFormField(form, 'linkedActivityId') || null,
      linkedSessionId: readFormField(form, 'linkedSessionId') || null,
      contributesToPlan: contributes,
      awardsStudentHours: awards,
    });
    if (!parsed.success) {
      this.fieldErrors = fieldErrorsFrom(parsed.error.issues);
      this.status = {
        tone: 'error',
        message:
          parsed.error.issues[0]?.message ??
          'Check the highlighted meeting fields and try again.',
      };
      this.emit();
      return;
    }

    this.saving = true;
    this.fieldErrors = {};
    this.status = null;
    this.emit();
    try {
      if (meetingId) {
        await this.repository.updateMeeting(meetingId, parsed.data);
      } else {
        await this.repository.createMeeting(parsed.data);
      }
      this.creatingMeeting = false;
      this.editingMeetingId = null;
      this.meetings = await this.repository.listMeetings();
      this.meetingAttendance = await this.repository.listMeetingAttendance();
      this.status = {
        tone: 'success',
        message: meetingId ? 'Meeting saved.' : 'Meeting recorded.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private async deleteMeeting(meetingId: string): Promise<void> {
    this.saving = true;
    this.emit();
    try {
      await this.repository.deleteMeeting(meetingId);
      this.confirmingDeleteMeetingId = null;
      this.meetings = await this.repository.listMeetings();
      this.meetingAttendance = await this.repository.listMeetingAttendance();
      this.status = {
        tone: 'success',
        message: 'Meeting and its own attendance were deleted. Activity attendance was untouched.',
      };
    } catch (error) {
      this.status = { tone: 'error', message: errorMessage(error) };
    } finally {
      this.saving = false;
      this.emit();
    }
  }

  private clearMessages(): void {
    this.fieldErrors = {};
    this.status = null;
  }

  private clearTransient(): void {
    this.clearMessages();
    this.creatingMeeting = false;
    this.editingMeetingId = null;
    this.confirmingDeleteMeetingId = null;
  }

  private emit(): void {
    this.callbacks.onChange();
  }
}
