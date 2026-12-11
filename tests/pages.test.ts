import { describe, expect, it } from 'vitest';
import {
  createDefaultUnitProfile,
  isUnitProfileConfigured,
  unitProfileHeading,
  type UnitProfile,
} from '../src/domain/settings';
import {
  type AcademicYear,
  type ActionPlan,
  type ActivityDefinition,
} from '../src/domain/action-plan';
import type { Activity, ActivitySession } from '../src/domain/activity';
import { buildPlanProgress } from '../src/domain/plan-progress';
import {
  buildMeetingAttendanceReport,
  buildSessionAttendanceReport,
  buildStudentHoursReport,
  buildStudentReport,
  emptyReportFilters,
  type ReportSource,
} from '../src/domain/student-hours';
import { emptyStudentImportMapping } from '../src/domain/student-import';
import type { Student, StudentEnrollment } from '../src/domain/student';
import type { Meeting } from '../src/domain/attendance';
import { emptyFinancialFilters } from '../src/domain/finance';
import { emptyBackupSnapshot } from '../src/domain/backup';
import {
  renderActionPlan,
  type ActionPlanView,
} from '../src/features/action-plan/action-plan-page';
import {
  renderAttendance,
  type AttendanceView,
} from '../src/features/attendance/attendance-page';
import { renderDashboard } from '../src/features/dashboard/dashboard-page';
import {
  renderActivities,
  type ActivitiesView,
} from '../src/features/activities/activities-page';
import {
  renderFinance,
  type FinanceView,
} from '../src/features/finance/finance-page';
import { renderMore } from '../src/features/more/more-page';
import {
  renderReports,
  type ReportsView,
} from '../src/features/reports/reports-page';
import { renderSettings } from '../src/features/settings/settings-page';
import {
  renderStudents,
  type StudentsView,
} from '../src/features/students/students-page';
import { SECONDARY_NAV } from '../src/app/navigation';

const profile: UnitProfile = {
  id: 'unit-profile',
  schoolName: 'Government Higher Secondary School',
  nssUnitNumber: 'Unit 42',
  programmeOfficerName: 'A. Officer',
  reportHeaderNote: 'NSS Annual Report',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const storage = {
  supported: true,
  persisted: true,
  usageBytes: 2048,
  quotaBytes: 1024 * 1024,
};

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
  typeTargets: {
    orientation: 120,
    community_service: 180,
    campus_activities: 60,
  },
  notes: '',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const prescribed: ActivityDefinition = {
  id: 'def-prescribed',
  actionPlanId: plan.id,
  source: 'prescribed',
  prescribedKey: 'orientation-induction',
  activityType: 'orientation',
  name: 'Induction Programme',
  description: 'Supplied by the programme office',
  targetMinutes: 120,
  sortOrder: 1,
  locked: true,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

const custom: ActivityDefinition = {
  id: 'def-custom',
  actionPlanId: plan.id,
  source: 'custom',
  prescribedKey: null,
  activityType: 'community_service',
  name: 'Campus Clean-up',
  description: 'Local custom activity',
  targetMinutes: 60,
  sortOrder: 2,
  locked: false,
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

function planView(): ActionPlanView {
  const selectedDefinitions = [prescribed, custom];
  return {
    years: [year],
    plans: [plan],
    definitions: selectedDefinitions,
    selectedYear: year,
    selectedPlan: plan,
    selectedDefinitions,
    progress: buildPlanProgress(plan, selectedDefinitions, [
      {
        activityType: 'orientation',
        definitionId: prescribed.id,
        minutes: 30,
      },
      {
        activityType: 'community_service',
        definitionId: custom.id,
        minutes: 90,
      },
    ]),
    loading: false,
    loadError: null,
    fieldErrors: {},
    status: { tone: 'success', message: 'Plan targets saved.' },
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

describe('domain settings', () => {
  it('creates an empty default profile and detects configuration', () => {
    const empty = createDefaultUnitProfile('2026-12-07T10:00:00.000Z');
    expect(empty.schoolName).toBe('');
    expect(isUnitProfileConfigured(empty)).toBe(false);
    expect(unitProfileHeading(empty)).toBe('NSS Officer Desk');

    expect(isUnitProfileConfigured(profile)).toBe(true);
    expect(unitProfileHeading(profile)).toBe(
      'Government Higher Secondary School',
    );
    expect(
      isUnitProfileConfigured({ ...profile, programmeOfficerName: '   ' }),
    ).toBe(false);
  });
});

describe('dashboard page', () => {
  it('shows only plan progress once the profile and plan exist', () => {
    const definitions = [prescribed, custom];
    const html = renderDashboard({
      profile,
      profileError: null,
      plan: {
        year,
        plan,
        definitions,
        progress: buildPlanProgress(plan, definitions, [
          {
            activityType: 'orientation',
            definitionId: prescribed.id,
            minutes: 30,
          },
          {
            activityType: 'community_service',
            definitionId: custom.id,
            minutes: 90,
          },
        ]),
      },
      hasYears: true,
      studentCount: 12,
    });

    expect(html).toContain('Annual plan progress');
    expect(html).toContain('2026-27');
    expect(html).toContain('Orientation');
    expect(html).toContain('0.5 h / 2 h');
    expect(html).toContain('Community Service');
    expect(html).toContain('1.5 h / 3 h');
    expect(html).toContain('Add activity');
    expect(html).not.toContain('Individual targets');
    expect(html).not.toContain('Ready');
    expect(html).not.toContain('offline');
  });

  it('asks for setup one step at a time and never shows fake records', () => {
    const profileStep = renderDashboard({
      profile: createDefaultUnitProfile(),
      profileError: null,
      plan: null,
      hasYears: false,
      studentCount: 0,
    });
    expect(profileStep).toContain('Set up your profile');
    expect(profileStep).toContain('data-route="settings"');
    expect(profileStep).not.toContain('data-route="students"');

    const planStep = renderDashboard({
      profile,
      profileError: null,
      plan: null,
      hasYears: false,
      studentCount: 0,
    });
    expect(planStep).toContain('Set up the action plan');
    expect(planStep).toContain('data-route="action-plan"');

    const studentsStep = renderDashboard({
      profile,
      profileError: null,
      plan: {
        year,
        plan,
        definitions: [],
        progress: buildPlanProgress(plan, [], []),
      },
      hasYears: true,
      studentCount: 0,
    });
    expect(studentsStep).toContain('Add students');
    expect(studentsStep).toContain('data-route="students"');
  });

  it('shows the last recorded activity with session and money actions', () => {
    const activity: Activity = {
      id: 'act-1',
      actionPlanId: plan.id,
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: 'Village Cleanup',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    };
    const session: ActivitySession = {
      id: 'ses-1',
      activityId: activity.id,
      date: '2026-09-12',
      minutes: 120,
      description: 'Cleared the canal bank',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    };
    const html = renderDashboard({
      profile,
      profileError: null,
      plan: {
        year,
        plan,
        definitions: [],
        progress: buildPlanProgress(plan, [], []),
      },
      hasYears: true,
      activities: [activity],
      sessions: [session],
      studentCount: 4,
    });

    expect(html).toContain('Last recorded activity');
    expect(html).toContain('Village Cleanup');
    expect(html).toContain('Cleared the canal bank');
    expect(html).toContain('data-dashboard-action="add-session"');
    expect(html).toContain('data-dashboard-action="edit-session"');
    expect(html).toContain('data-dashboard-action="add-activity"');
  });

  it('offers add-session for the last activity before any session exists', () => {
    const activity: Activity = {
      id: 'act-9',
      actionPlanId: plan.id,
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'campus_activities',
      name: 'Library Drive',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
    };
    const html = renderDashboard({
      profile,
      profileError: null,
      plan: {
        year,
        plan,
        definitions: [],
        progress: buildPlanProgress(plan, [], []),
      },
      hasYears: true,
      activities: [activity],
      sessions: [],
      studentCount: 4,
    });

    expect(html).toContain('Last recorded activity');
    expect(html).toContain('Library Drive');
    expect(html).toContain('No sessions yet');
    expect(html).toContain('data-dashboard-action="add-session" data-activity-id="act-9"');
  });

  it('escapes stored activity text in the last-activity card', () => {
    const activity: Activity = {
      id: 'act-1',
      actionPlanId: plan.id,
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: '<script>alert(1)</script>',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: null,
      sortOrder: 1,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    };
    const session: ActivitySession = {
      id: 'ses-1',
      activityId: activity.id,
      date: '2026-09-12',
      minutes: 60,
      description: '"><img src=x>',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    };
    const html = renderDashboard({
      profile,
      profileError: null,
      plan: {
        year,
        plan,
        definitions: [],
        progress: buildPlanProgress(plan, [], []),
      },
      hasYears: true,
      activities: [activity],
      sessions: [session],
      studentCount: 4,
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('"><img');
  });
});

describe('activities page', () => {
  const activityA: Activity = {
    id: 'act-a',
    actionPlanId: plan.id,
    parentActivityId: null,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Village Cleanup',
    description: 'Clean the canal bank',
    status: 'active',
    targetMinutes: null,
    fundingCategory: null,
    sortOrder: 1,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const activityB: Activity = {
    ...activityA,
    id: 'act-b',
    activityType: 'orientation',
    name: 'Induction Day',
    sortOrder: 2,
  };
  const activityC: Activity = {
    ...activityA,
    id: 'act-c',
    activityType: 'campus_activities',
    name: 'Library Drive',
    sortOrder: 3,
  };
  const sessionA1: ActivitySession = {
    id: 'ses-a1',
    activityId: activityA.id,
    date: '2026-09-12',
    minutes: 120,
    description: 'Cleared the canal bank',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const sessionA2: ActivitySession = {
    ...sessionA1,
    id: 'ses-a2',
    date: '2026-09-19',
    minutes: 60,
    description: 'Planted saplings',
  };
  const sessionB1: ActivitySession = {
    ...sessionA1,
    id: 'ses-b1',
    activityId: activityB.id,
    date: '2026-10-01',
    minutes: 90,
    description: 'Welcomed new volunteers',
  };

  function makeView(overrides: Partial<ActivitiesView> = {}): ActivitiesView {
    return {
      years: [year],
      plans: [plan],
      definitions: [],
      activities: [activityA, activityB, activityC],
      selectedYear: year,
      selectedPlan: plan,
      selectedActivityId: null,
      selectedActivity: null,
      sessions: [sessionA1, sessionA2, sessionB1],
      expenseCategories: [],
      transactions: [],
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
      ...overrides,
    };
  }

  it('lists only activities with a type/session-count preview and no session detail', () => {
    const html = renderActivities(makeView());

    expect(html).toContain('>Activities</h1>');
    expect(html).toContain('All activities');
    expect(html).toContain('Village Cleanup');
    expect(html).toContain('Induction Day');
    expect(html).toContain('Library Drive');
    // Per-activity preview: type, number of sessions and recorded hours.
    expect(html).toContain('Community Service · 2 sessions · 3 h');
    expect(html).toContain('Orientation · 1 session · 1.5 h');
    expect(html).toContain('Campus Activities · 0 sessions · 0 h');
    expect(html.match(/data-testid="activity-preview"/g)).toHaveLength(3);
    expect(html).toContain(
      'data-plan-action="start-edit-activity" data-activity-id="act-a"',
    );
    expect(html).toContain('data-testid="start-add-activity"');
    // No session detail or session add/edit forms on the activities list.
    expect(html).not.toContain('Cleared the canal bank');
    expect(html).not.toContain('Welcomed new volunteers');
    expect(html).not.toContain('activity-session-row');
    expect(html).not.toContain('data-plan-form="save-session"');
    expect(html).not.toContain('data-plan-action="start-add-session"');
    expect(html).not.toContain('name="sessionDate"');
    expect(html).not.toContain('id="session-register-heading"');
    // Activity-level money lives inside the activity, not the list preview.
    expect(html).not.toContain('data-plan-action="start-activity-finance"');
  });

  it('offers View instead of Edit for activities in an archived year', () => {
    const archivedYear = { ...year, status: 'archived' as const };
    const html = renderActivities(
      makeView({ selectedYear: archivedYear, years: [archivedYear] }),
    );
    expect(html).toContain('>View</md-text-button>');
    expect(html).not.toContain('>Edit</md-text-button>');
  });

  it('shows sessions in detail only inside the dedicated edit page for that activity', () => {
    const html = renderActivities(makeView({ editingActivityId: activityA.id }));

    expect(html).toContain('data-testid="activity-edit-page"');
    expect(html).toContain('data-activity-id="act-a"');
    expect(html).toContain('data-testid="back-to-activities"');
    expect(html).toContain('Back to activities');
    expect(html).toContain('>Village Cleanup</h1>');
    // The edit form is generated from the stored activity record.
    expect(html).toContain('Edit activity');
    expect(html).toContain('value="Village Cleanup"');
    // Only this activity's sessions appear, in detail.
    expect(html).toContain('Cleared the canal bank');
    expect(html).toContain('Planted saplings');
    expect(html.match(/data-testid="activity-session-row"/g)).toHaveLength(2);
    expect(html).not.toContain('Welcomed new volunteers');
    expect(html).not.toContain('Induction Day');
    expect(html).not.toContain('Library Drive');
    expect(html).not.toContain('data-testid="activity-row"');
    // Adding a session is offered inside the activity, scoped to it.
    expect(html).toContain('data-plan-action="start-add-session"');
    expect(html).toContain('data-activity-id="act-a"');
    expect(html).not.toContain('data-plan-form="save-session"');
  });

  it('scopes the add-session form to the open activity with no activity picker', () => {
    const html = renderActivities(
      makeView({
        editingActivityId: activityA.id,
        sessionActivityId: activityA.id,
      }),
    );

    expect(html).toContain('Add session to Village Cleanup');
    expect(html).toContain(
      'data-plan-form="save-session" data-activity-id="act-a"',
    );
    expect(html).not.toContain('id="session-activity"');
    expect(html).not.toContain('name="activityId"');
    expect(html).not.toContain('Induction Day');
    expect(html).not.toContain('Library Drive');
  });

  it('edits a session (with its finance block) inside its own activity only', () => {
    const html = renderActivities(
      makeView({
        editingActivityId: activityA.id,
        editingSessionId: sessionA1.id,
      }),
    );

    expect(html).toContain('Edit session');
    expect(html).toContain(
      'data-plan-form="save-session" data-session-id="ses-a1"',
    );
    expect(html).toContain('data-testid="session-finance"');
    expect(html).toContain('Fund raised (optional, one per session)');
    expect(html).not.toContain('Welcomed new volunteers');
  });

  it('keeps an archived year read-only in the activity detail while showing its sessions', () => {
    const archivedYear = { ...year, status: 'archived' as const };
    const html = renderActivities(
      makeView({
        selectedYear: archivedYear,
        years: [archivedYear],
        editingActivityId: activityA.id,
      }),
    );

    expect(html).toContain('This academic year is archived');
    expect(html).toContain('Activity details');
    expect(html).toContain('Cleared the canal bank');
    expect(html).not.toContain('data-plan-form="edit-activity"');
    expect(html).not.toContain('data-plan-action="start-add-session"');
    expect(html).not.toContain('data-plan-action="start-activity-finance"');
  });

  it('escapes stored activity and session text in the list and detail pages', () => {
    const hostileActivity: Activity = {
      ...activityA,
      name: '<script>alert(1)</script>',
    };
    const hostileSession: ActivitySession = {
      ...sessionA1,
      description: '"><img src=x>',
    };
    const listHtml = renderActivities(
      makeView({ activities: [hostileActivity], sessions: [hostileSession] }),
    );
    expect(listHtml).not.toContain('<script>alert(1)</script>');
    expect(listHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(listHtml).not.toContain('Cleared the canal bank');

    const detailHtml = renderActivities(
      makeView({
        activities: [hostileActivity],
        sessions: [hostileSession],
        editingActivityId: hostileActivity.id,
      }),
    );
    expect(detailHtml).not.toContain('"><img');
    expect(detailHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('action plan page', () => {
  it('renders years, targets, prescribed/custom labels and import controls', () => {
    const view = planView();
    view.addingCustom = true;
    const html = renderActionPlan(view);

    expect(html).toContain('data-testid="action-plan-page"');
    expect(html).toContain('data-testid="plan-year-select"');
    expect(html).toContain('2026-27');
    expect(html).toContain('data-testid="type-targets-form"');
    expect(html).toContain('name="orientation"');
    expect(html).toContain('name="community_service"');
    expect(html).toContain('name="campus_activities"');
    expect(html).toContain('Induction Programme');
    expect(html).toContain('Prescribed');
    expect(html).toContain('Read-only');
    // Only the custom definition exposes edit/delete controls.
    expect(html.match(/data-plan-action="start-edit-definition"/g)).toHaveLength(
      1,
    );
    expect(
      html.match(/data-plan-action="start-delete-definition"/g),
    ).toHaveLength(1);
    expect(html).toContain('Campus Clean-up');
    expect(html).toContain('Custom');
    expect(html).toContain('data-testid="add-custom-form"');
    expect(html).toContain('data-testid="import-prescribed-form"');
    expect(html).toContain('Plan targets saved.');
    expect(html).not.toContain('demo student');
  });

  it('makes archived years visibly read-only until reopened for correction', () => {
    const view = planView();
    view.selectedYear = { ...year, status: 'archived' };
    const html = renderActionPlan(view);

    expect(html).toContain('This year is archived');
    expect(html).toContain('Reopen for correction');
    expect(html).toContain('Read-only targets');
    expect(html).not.toContain('data-testid="type-targets-form"');
    expect(html).not.toContain('data-testid="add-custom-form"');
  });

  it('shows validation errors next to plan forms', () => {
    const view = planView();
    view.fieldErrors = {
      label: 'Enter an academic-year label.',
      orientation: 'Enter hours.',
    };
    view.status = {
      tone: 'error',
      message: 'Check the highlighted year fields and try again.',
    };
    const html = renderActionPlan(view);

    expect(html).toContain('error-text="Enter an academic-year label."');
    expect(html).toContain('error-text="Enter hours."');
    expect(html).toContain('Check the highlighted year fields and try again.');
  });
});

describe('settings page', () => {
  it('renders editable profile fields, theme and storage status', () => {
    const html = renderSettings({
      profile,
      profileError: null,
      fieldErrors: {},
      saving: false,
      saved: true,
      themeMode: 'dark',
      installed: false,
      canInstall: true,
      isIos: false,
      version: '0.4.0',
      online: true,
      offlineReady: true,
      swRegistered: true,
      storage,
      storageRequesting: false,
    });

    expect(html).toContain('id="settings-form"');
    expect(html).toContain('name="schoolName"');
    expect(html).toContain('value="Government Higher Secondary School"');
    expect(html).toContain('name="nssUnitNumber"');
    expect(html).toContain('name="programmeOfficerName"');
    expect(html).toContain('name="reportHeaderNote"');
    expect(html).toContain('Saved on this device.');
    expect(html).toContain('value="dark"');
    expect(html).toContain('checked');
    expect(html).toContain('Persistent storage granted');
    expect(html).toContain('2 KB used of 1 MB available');
    expect(html).toContain('data-action="install"');
    expect(html).toContain('v0.4.0');
  });

  it('shows validation and save failures visibly', () => {
    const html = renderSettings({
      profile: createDefaultUnitProfile(),
      profileError: 'Stored profile is invalid.',
      fieldErrors: { schoolName: 'School name is required.' },
      saving: false,
      saved: false,
      themeMode: 'system',
      installed: false,
      canInstall: false,
      isIos: true,
      version: '0.4.0',
      online: false,
      offlineReady: false,
      swRegistered: false,
      storage: {
        supported: true,
        persisted: false,
        usageBytes: null,
        quotaBytes: null,
      },
      storageRequesting: false,
    });

    expect(html).toContain('Stored profile is invalid.');
    expect(html).toContain('error-text="School name is required."');
    expect(html).toContain('Best-effort storage');
    expect(html).toContain('Share → Add to Home Screen');
    expect(html).not.toContain('Offline — serving the cached app shell.');
    expect(html).toContain('data-action="request-persistent-storage"');
  });

  it('renders the backup preview, counts and explicit restore choices', () => {
    const snapshot = emptyBackupSnapshot(6, '2026-12-09T10:30:00.000Z');
    snapshot.tables.students.push({
      id: 'student-1',
      enrollmentNumber: 'NSS-001',
      normalizedEnrollmentNumber: 'NSS-001',
      applicationNumber: '',
      name: 'Anita Example',
      phone: '',
      dateOfBirth: null,
      gender: '',
      bloodType: '',
      nssEnrollmentDate: null,
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    const html = renderSettings({
      profile,
      profileError: null,
      fieldErrors: {},
      saving: false,
      saved: false,
      themeMode: 'system',
      installed: false,
      canInstall: false,
      isIos: false,
      version: '1.0.0',
      online: true,
      offlineReady: true,
      swRegistered: true,
      storage,
      storageRequesting: false,
      backup: {
        busy: false,
        status: {
          tone: 'info',
          message: 'Backup file accepted. Review the preview and confirm before restoring.',
        },
        preview: {
          fileName: 'nss-officer-backup-2026-12-09.json',
          snapshot,
          counts: { students: 1 },
          integrityErrors: [],
        },
      },
    });

    expect(html).toContain('Backup and restore');
    expect(html).toContain('id="backup-file-input"');
    expect(html).toContain('for="backup-file-input"');
    expect(html).toContain('data-action="create-backup"');
    expect(html).toContain('data-testid="backup-preview"');
    expect(html).toContain('nss-officer-backup-2026-12-09.json');
    expect(html).toContain('Students 1');
    expect(html).toContain('data-action="restore-mode-replace"');
    expect(html).toContain('data-action="restore-mode-merge"');
    expect(html).toContain('data-action="restore-cancel"');
    expect(html).toContain('Backup file accepted');
  });
});

describe('students page', () => {
  const student: Student = {
    id: 'student-1',
    enrollmentNumber: 'NSS-001',
    normalizedEnrollmentNumber: 'NSS-001',
    applicationNumber: '',
    name: 'Anita Example',
    phone: '',
    dateOfBirth: null,
    gender: '',
    bloodType: '',
    nssEnrollmentDate: null,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const enrollment: StudentEnrollment = {
    id: 'enrollment-1',
    studentId: student.id,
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
  const baseView: StudentsView = {
    years: [year],
    selectedYear: year,
    rows: [],
    enrollments: [],
    loading: false,
    loadError: null,
    saving: false,
    fieldErrors: {},
    status: null,
    creatingStudent: false,
    editingStudentId: null,
    reportStudentId: null,
    studentReport: null,
    reportLanguage: 'both',
    completingBatchLabel: null,
    importOpen: false,
    importFileName: '',
    importHeaders: [],
    importMapping: emptyStudentImportMapping(),
    importPreview: null,
    importError: null,
    importDefaults: { batchLabel: '', grade: '', stream: '' },
  };

  it('shows an honest empty register and the Excel/CSV import entry point', () => {
    const html = renderStudents(baseView);
    expect(html).toContain('No students recorded yet');
    expect(html).toContain('Download CSV template');
    expect(html).toContain('data-testid="student-import-file"');
  });

  it('renders identity and year-specific enrolment separately', () => {
    const html = renderStudents({
      ...baseView,
      rows: [{ student, enrollment }],
      enrollments: [enrollment],
    });
    expect(html).toContain('Anita Example');
    expect(html).toContain('NSS-001');
    expect(html).toContain('Plus One');
    expect(html).toContain('Grade 11');
    expect(html).toContain('data-students-action="start-complete-batch"');
  });

  it('offers exactly one Edit button and a student report per card', () => {
    const html = renderStudents({
      ...baseView,
      rows: [{ student, enrollment }],
      enrollments: [enrollment],
    });
    expect(html.match(/data-students-action="start-edit-student"/g)).toHaveLength(1);
    expect(html).toContain('>\n                Edit\n              </md-text-button>');
    expect(html).not.toContain('start-edit-enrollment');
    expect(html).not.toContain('start-enroll-student');
    expect(html).not.toContain('Edit details');
    expect(html).toContain('data-students-action="view-student-report"');
    expect(html).toContain('റിപ്പോർട്ട് കാണുക');
  });

  it('shows a particular student report with session attendance and hours', () => {
    const reportSource: ReportSource = {
      actionPlanId: plan.id,
      academicYearId: year.id,
      activities: [],
      sessions: [],
      attendance: [],
      meetings: [],
      meetingAttendance: [],
      students: [student],
      enrollments: [enrollment],
      filters: emptyReportFilters(),
    };
    const html = renderStudents({
      ...baseView,
      rows: [{ student, enrollment }],
      enrollments: [enrollment],
      reportStudentId: student.id,
      studentReport: buildStudentReport(reportSource, student.id),
    });
    expect(html).toContain('data-testid="student-report-panel"');
    expect(html).toContain('വിദ്യാർത്ഥി റിപ്പോർട്ട്');
    expect(html).toContain('Anita Example');
    expect(html).toContain('data-export="student-report"');
  });

  it('makes archived years read-only for enrolment writes', () => {
    const archivedYear = { ...year, status: 'archived' as const };
    const html = renderStudents({
      ...baseView,
      years: [archivedYear],
      selectedYear: archivedYear,
      rows: [{ student, enrollment }],
      enrollments: [enrollment],
    });
    expect(html).toContain('This year is archived.');
    expect(html).not.toContain('data-testid="start-add-student"');
    expect(html).not.toContain('Download CSV template');
  });
});

describe('attendance page', () => {
  const activity: Activity = {
    id: 'activity-1',
    actionPlanId: plan.id,
    parentActivityId: null,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Community Outreach',
    description: '',
    status: 'active',
    targetMinutes: null,
    fundingCategory: null,
    sortOrder: 1,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const session: ActivitySession = {
    id: 'session-1',
    activityId: activity.id,
    date: '2026-09-12',
    minutes: 120,
    description: '',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const meeting: Meeting = {
    id: 'meeting-1',
    academicYearId: year.id,
    date: '2026-09-20',
    title: 'Monthly NSS meeting',
    description: '',
    durationMinutes: 60,
    linkedActivityId: activity.id,
    linkedSessionId: null,
    contributesToPlan: true,
    awardsStudentHours: false,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const baseView: AttendanceView = {
    years: [year],
    selectedYear: year,
    plan,
    activities: [activity],
    subActivities: [],
    sessions: [],
    selectedSubActivity: null,
    selectedSession: null,
    roster: [],
    activityAttendance: [],
    meetings: [],
    meetingAttendance: [],
    tab: 'sessions',
    loading: false,
    loadError: null,
    saving: false,
    fieldErrors: {},
    status: null,
    creatingMeeting: false,
    editingMeetingId: null,
    confirmingDeleteMeetingId: null,
  };

  it('explains when no activity sessions exist', () => {
    const html = renderAttendance(baseView);
    expect(html).toContain('No activities exist');
    expect(html).not.toContain('data-testid="attendance-roster"');
  });

  it('renders subactivity session attendance and the separate meeting register', () => {
    const html = renderAttendance({
      ...baseView,
      subActivities: [activity],
      sessions: [session],
      selectedSubActivity: activity,
      selectedSession: session,
      tab: 'meetings',
      meetings: [meeting],
    });
    expect(html).toContain('Session attendance');
    expect(html).toContain('Regular meetings');
    expect(html).toContain('Monthly NSS meeting');
    expect(html).toContain('Plan hours');
    expect(html).toContain('data-testid="meeting-attendance"');
    expect(html).toContain('No students are enrolled');
  });
});

describe('reports page', () => {
  const reportStudent: Student = {
    id: 'student-report-1',
    enrollmentNumber: 'NSS-010',
    normalizedEnrollmentNumber: 'NSS-010',
    applicationNumber: '',
    name: 'Anita Example',
    phone: '',
    dateOfBirth: null,
    gender: '',
    bloodType: '',
    nssEnrollmentDate: null,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const reportEnrollment: StudentEnrollment = {
    id: 'enrollment-report-1',
    studentId: reportStudent.id,
    academicYearId: year.id,
    batchLabel: 'Plus One',
    grade: '11',
    stream: 'Science',
    status: 'active',
    startDate: null,
    endDate: null,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const main: Activity = {
    id: 'report-main',
    actionPlanId: plan.id,
    parentActivityId: null,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Community Outreach',
    description: '',
    status: 'active',
    targetMinutes: null,
    fundingCategory: null,
    sortOrder: 1,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const sub: Activity = {
    ...main,
    id: 'report-sub',
    parentActivityId: main.id,
    name: 'Village Cleanup',
    activityType: 'community_service',
    sortOrder: 1,
  };
  const subSession: ActivitySession = {
    id: 'report-session',
    activityId: sub.id,
    date: '2026-09-12',
    minutes: 120,
    description: '',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const meeting: Meeting = {
    id: 'report-meeting',
    academicYearId: year.id,
    date: '2026-09-20',
    title: 'Monthly NSS meeting',
    description: '',
    durationMinutes: 60,
    linkedActivityId: sub.id,
    linkedSessionId: subSession.id,
    contributesToPlan: true,
    awardsStudentHours: true,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  };
  const source: ReportSource = {
    actionPlanId: plan.id,
    academicYearId: year.id,
    activities: [main, sub],
    sessions: [subSession],
    attendance: [
      {
        id: 'report-attendance',
        sessionId: subSession.id,
        studentId: reportStudent.id,
        status: 'present',
        recordedAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
    ],
    meetings: [meeting],
    meetingAttendance: [
      {
        id: 'report-meeting-attendance',
        meetingId: meeting.id,
        studentId: reportStudent.id,
        status: 'present',
        recordedAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
    ],
    students: [reportStudent],
    enrollments: [reportEnrollment],
    filters: emptyReportFilters(),
  };
  const baseView: ReportsView = {
    selectedYear: year,
    language: 'both',
    tab: 'attendance',
    studentReport: buildStudentHoursReport(source),
    sessionReport: buildSessionAttendanceReport(source),
    meetingReport: buildMeetingAttendanceReport(source),
    activities: [main, sub],
    expenseCategories: [],
    transactions: [],
    statement: {
      rows: [],
      totals: {
        incomingPaise: 500_000,
        outgoingPaise: 12_345,
        netFlowPaise: 487_655,
        entryCount: 0,
      },
      byCategory: [],
    },
    loading: false,
    loadError: null,
  };

  it('renders attendance and hours per student with Malayalam headings and no filters', () => {
    const html = renderReports(baseView);
    expect(html).toContain('data-testid="reports-page"');
    expect(html).toContain('Anita Example');
    expect(html).toContain('data-testid="student-activity-hours"');
    expect(html).toContain('2 h');
    expect(html).toContain('1 h');
    expect(html).toContain('Current academic year / നിലവിലെ അധ്യയന വർഷം: 2026-27');
    expect(html).toContain('പ്രവർത്തന മണിക്കൂർ');
    expect(html).toContain('data-testid="report-language"');
    expect(html).not.toContain('data-reports-filter');
    expect(html).not.toContain('reports-year-select');
    expect(html).not.toContain('data-report-section');
    expect(html).not.toContain('report-export-options');
  });

  it('renders the sessions report with exactly the six session columns', () => {
    const html = renderReports({ ...baseView, tab: 'sessions' });
    expect(html).toContain('data-testid="session-report-table"');
    expect(html).toContain('Date / തീയതി');
    expect(html).toContain('Activity / പ്രവർത്തനം');
    expect(html).toContain('Activity type / പ്രവർത്തന തരം');
    expect(html).toContain('Session / സെഷൻ');
    expect(html).toContain('Description / വിവരണം');
    expect(html).toContain('Hours / മണിക്കൂർ');
    expect(html).toContain('Village Cleanup');
    expect(html).toContain('Community Service');
    expect(html).toContain('2 h');
    expect(html).not.toContain('Main event');
    expect(html).not.toContain('Student marks');
    expect(html).not.toContain('Subactivity');
  });

  it('renders meetings in a simple table', () => {
    const html = renderReports({ ...baseView, tab: 'meetings' });
    expect(html).toContain('data-testid="meeting-report-table"');
    expect(html).toContain('Monthly NSS meeting');
    expect(html).toContain('Meeting / യോഗം');
  });

  it('renders the complete-year finance report', () => {
    const html = renderReports({ ...baseView, tab: 'finance' });
    expect(html).toContain('data-testid="finance-report-totals"');
    expect(html).toContain('₹5,000.00');
    expect(html).toContain('വരവ്');
    expect(html).toContain('No transactions recorded this year');
  });

  it('shows honest empty states without fake rows', () => {
    const html = renderReports({
      ...baseView,
      tab: 'attendance',
      studentReport: { rows: [], totals: baseView.studentReport.totals },
      sessionReport: { rows: [], totals: { present: 0, absent: 0, unmarked: 0 } },
      meetingReport: { rows: [], totals: { present: 0, absent: 0, unmarked: 0 } },
    });
    expect(html).toContain('No students enrolled this year');
    expect(html).not.toContain('demo student');

    const noYear = renderReports({ ...baseView, selectedYear: null });
    expect(noYear).toContain('data-testid="reports-no-year"');
    expect(noYear).toContain('No current academic year is active');
  });
});

describe('more page', () => {
  it('lists secondary destinations behind More', () => {
    const html = renderMore({ links: SECONDARY_NAV });
    expect(html).toContain('data-route="action-plan"');
    expect(html).toContain('data-route="students"');
    expect(html).toContain('data-route="finance"');
    expect(html).toContain('data-route="reports"');
    expect(html).toContain('data-route="settings"');
    expect(html).not.toContain('data-route="attendance"');
    expect(html).not.toContain('data-route="activities"');
  });
});

describe('finance page', () => {
  const baseView: FinanceView = {
    years: [year],
    selectedYear: year,
    plan,
    activities: [],
    mainActivities: [],
    expenseCategories: [],
    activeExpenseCategories: [],
    transactions: [],
    filters: emptyFinancialFilters(),
    appliedFilters: [],
    statement: {
      rows: [],
      totals: {
        incomingPaise: 0,
        outgoingPaise: 0,
        netFlowPaise: 0,
        entryCount: 0,
      },
      byCategory: [],
    },
    tab: 'statement',
    fundraiserReport: null,
    fundraiserActivityOptions: [],
    selectedFundraiserActivityId: null,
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

  it('shows incoming, outgoing and net recorded flow without calling it a bank balance', () => {
    const html = renderFinance({
      ...baseView,
      statement: {
        rows: [],
        totals: {
          incomingPaise: 500_000,
          outgoingPaise: 12_345,
          netFlowPaise: 487_655,
          entryCount: 2,
        },
        byCategory: [
          {
            category: 'general',
            incomingPaise: 500_000,
            outgoingPaise: 12_345,
            entryCount: 2,
          },
        ],
      },
    });

    expect(html).toContain('₹5,000.00');
    expect(html).toContain('₹123.45');
    expect(html).toContain('₹4,876.55');
    expect(html).toContain('net recorded flow');
    expect(html).toContain('not a bank balance');
    expect(html).toContain('No transactions match these filters');
    expect(html).not.toContain('demo student');
  });

  it('renders the fundraiser tab with honest empty state', () => {
    const html = renderFinance({ ...baseView, tab: 'fundraisers' });
    expect(html).toContain('Fundraiser report');
    expect(html).toContain('No main event exists for this academic year yet');
  });
});
