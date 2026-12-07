import { describe, expect, it } from 'vitest';
import {
  createDefaultUnitProfile,
  isUnitProfileConfigured,
  unitProfileHeading,
  type UnitProfile,
} from '../src/domain/settings';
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
      version: '0.2.0',
    });

    expect(html).toContain('Your NSS records, on your device');
    expect(html).toContain('Government Higher Secondary School');
    expect(html).toContain('Unit 42');
    expect(html).toContain('Ready');
    expect(html).toContain('Planned modules');
    expect(html).toContain('data-route="action-plan"');
    expect(html).toContain('data-route="students"');
    expect(html).toContain('v0.2.0');
  });

  it('asks for setup and never shows fake records', () => {
    const html = renderDashboard({
      profile: createDefaultUnitProfile(),
      profileError: null,
      storage: UNKNOWN_STORAGE,
      online: false,
      offlineReady: false,
      version: '0.2.0',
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
      version: '0.2.0',
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('"><img');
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
      version: '0.2.0',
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
    expect(html).toContain('v0.2.0');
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
      version: '0.2.0',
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
  it('renders an explicit placeholder for every planned module', () => {
    for (const route of [
      'action-plan',
      'activities',
      'students',
      'attendance',
      'finance',
      'reports',
    ] as const) {
      const module = getModulePlaceholder(route);
      expect(module).not.toBeNull();
      const html = renderPlaceholder(module!);
      expect(html).toContain('Not implemented in M1');
      expect(html).toContain(module!.title);
      expect(html).toContain(`Planned · ${module!.milestone}`);
      expect(html).toContain('data-route="dashboard"');
      expect(html).not.toContain('demo student');
    }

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
