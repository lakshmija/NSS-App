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
import { buildPlanProgress } from '../src/domain/plan-progress';
import {
  renderActionPlan,
  type ActionPlanView,
} from '../src/features/action-plan/action-plan-page';
import { renderDashboard } from '../src/features/dashboard/dashboard-page';
import { renderMore } from '../src/features/more/more-page';
import { getModulePlaceholder } from '../src/features/placeholders/module-placeholders';
import { renderPlaceholder } from '../src/features/placeholders/placeholder-page';
import { renderSettings } from '../src/features/settings/settings-page';
import { SECONDARY_NAV } from '../src/app/navigation';
import { UNKNOWN_STORAGE } from '../src/pwa/storage';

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
  it('shows the unit profile, offline state and planned modules', () => {
    const html = renderDashboard({
      profile,
      profileError: null,
      storage,
      online: true,
      offlineReady: true,
      version: '0.4.0',
      plan: null,
      hasYears: false,
    });

    expect(html).toContain('Your NSS records, on your device');
    expect(html).toContain('Government Higher Secondary School');
    expect(html).toContain('Unit 42');
    expect(html).toContain('Ready');
    expect(html).toContain('Planned modules');
    expect(html).toContain('data-route="action-plan"');
    expect(html).toContain('data-route="students"');
    expect(html).toContain('v0.4.0');
    expect(html).toContain('Create your first academic year');
  });

  it('renders plan progress and individual targets from the shared calculator', () => {
    const definitions = [prescribed, custom];
    const html = renderDashboard({
      profile,
      profileError: null,
      storage,
      online: true,
      offlineReady: true,
      version: '0.4.0',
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
    });

    expect(html).toContain('Annual plan progress');
    expect(html).toContain('2026-27');
    expect(html).toContain('Orientation');
    expect(html).toContain('0.5 h / 2 h');
    expect(html).toContain('Community Service');
    expect(html).toContain('1.5 h / 3 h');
    expect(html).toContain('Individual targets');
    expect(html).toContain('Prescribed');
    expect(html).toContain('Custom');
    expect(html).toContain(
      'Activity hours and per-student hours are never combined.',
    );
  });

  it('explains when every academic year is archived', () => {
    const html = renderDashboard({
      profile,
      profileError: null,
      storage,
      online: true,
      offlineReady: true,
      version: '0.4.0',
      plan: null,
      hasYears: true,
    });

    expect(html).toContain('No active academic year');
    expect(html).toContain('Every stored year is archived and read-only.');
    expect(html).not.toContain('Create your first academic year');
  });

  it('asks for setup and never shows fake records', () => {
    const html = renderDashboard({
      profile: createDefaultUnitProfile(),
      profileError: null,
      storage: UNKNOWN_STORAGE,
      online: false,
      offlineReady: false,
      version: '0.4.0',
      plan: null,
      hasYears: false,
    });

    expect(html).toContain('Set up your unit profile');
    expect(html).toContain('Not set');
    expect(html).not.toContain('student 1');
    expect(html).not.toContain('attendance record');
  });

  it('escapes stored profile text in the dashboard', () => {
    const html = renderDashboard({
      profile: {
        ...profile,
        schoolName: '<script>alert(1)</script>',
        programmeOfficerName: '"><img src=x>',
      },
      profileError: null,
      storage,
      online: true,
      offlineReady: true,
      version: '0.4.0',
      plan: null,
      hasYears: false,
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('"><img');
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
    expect(html).toContain('Existing keys are skipped and never changed.');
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
    expect(html).toContain('Offline — serving the cached app shell.');
    expect(html).toContain('data-action="request-persistent-storage"');
  });
});

describe('placeholder and more pages', () => {
  it('renders an explicit placeholder for every remaining planned module', () => {
    for (const route of [
      'students',
      'attendance',
      'finance',
      'reports',
    ] as const) {
      const module = getModulePlaceholder(route);
      expect(module).not.toBeNull();
      const html = renderPlaceholder(module!);
      expect(html).toContain(`Planned for ${module!.milestone}`);
      expect(html).toContain(module!.title);
      expect(html).toContain(`Planned · ${module!.milestone}`);
      expect(html).toContain('data-route="dashboard"');
      expect(html).not.toContain('demo student');
    }

    expect(getModulePlaceholder('action-plan')).toBeNull();
    expect(getModulePlaceholder('activities')).toBeNull();
    expect(getModulePlaceholder('settings')).toBeNull();
  });

  it('lists secondary destinations behind More', () => {
    const html = renderMore({ links: SECONDARY_NAV });
    expect(html).toContain('data-route="attendance"');
    expect(html).toContain('data-route="finance"');
    expect(html).toContain('data-route="reports"');
    expect(html).toContain('data-route="settings"');
    expect(html).toContain('One device is the system of record');
  });
});
