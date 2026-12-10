import { describe, expect, it } from 'vitest';
import { formatBytes, pluralize } from '../src/shared/format';
import {
  DEFAULT_ROUTE,
  isRouteId,
  isSecondaryRoute,
  parseRoute,
  routeToHash,
} from '../src/app/route';
import { isNavItemActive } from '../src/app/navigation';

describe('hash router', () => {
  it('parses every planned module route', () => {
    expect(parseRoute('#/dashboard')).toBe('dashboard');
    expect(parseRoute('#/action-plan')).toBe('action-plan');
    expect(parseRoute('#/activities')).toBe('activities');
    expect(parseRoute('#/students')).toBe('students');
    expect(parseRoute('#/attendance')).toBe('attendance');
    expect(parseRoute('#/finance')).toBe('finance');
    expect(parseRoute('#/reports')).toBe('reports');
    expect(parseRoute('#/more')).toBe('more');
    expect(parseRoute('#/settings')).toBe('settings');
    expect(parseRoute('#/students?new=1')).toBe('students');
  });

  it('falls back to the dashboard for unknown or empty hashes', () => {
    expect(parseRoute('')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#/nope')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#//settings')).toBe('settings');
  });

  it('round-trips route ids and classifies secondary routes', () => {
    expect(routeToHash('students')).toBe('#/students');
    expect(parseRoute(routeToHash('settings'))).toBe('settings');
    expect(isRouteId('dashboard')).toBe(true);
    expect(isRouteId('tasks')).toBe(false);
    expect(isSecondaryRoute('finance')).toBe(true);
    expect(isSecondaryRoute('activities')).toBe(false);
  });

  it('keeps More active while a secondary destination is open', () => {
    expect(isNavItemActive('more', 'more')).toBe(true);
    expect(isNavItemActive('more', 'settings')).toBe(true);
    expect(isNavItemActive('more', 'students')).toBe(true);
    expect(isNavItemActive('more', 'attendance')).toBe(false);
    expect(isNavItemActive('more', 'dashboard')).toBe(false);
    expect(isNavItemActive('attendance', 'attendance')).toBe(true);
    expect(isNavItemActive('students', 'activities')).toBe(false);
  });
});

describe('format helpers', () => {
  it('formats byte counts for storage estimates', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB');
    expect(formatBytes(undefined)).toBe('Unknown');
    expect(formatBytes(Number.NaN)).toBe('Unknown');
    expect(formatBytes(-1)).toBe('Unknown');
  });

  it('pluralizes counts', () => {
    expect(pluralize(0, 'student')).toBe('0 students');
    expect(pluralize(1, 'student')).toBe('1 student');
    expect(pluralize(2, 'student')).toBe('2 students');
  });
});
