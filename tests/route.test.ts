import { describe, expect, it } from 'vitest';
import { formatBytes, pluralize } from '../src/lib/format';
import {
  DEFAULT_ROUTE,
  isRouteId,
  parseRoute,
  routeToHash,
} from '../src/lib/route';

describe('hash router', () => {
  it('parses known routes', () => {
    expect(parseRoute('#/home')).toBe('home');
    expect(parseRoute('#/tasks')).toBe('tasks');
    expect(parseRoute('#/settings')).toBe('settings');
    expect(parseRoute('#/tasks?new=1')).toBe('tasks');
  });

  it('falls back to home for unknown or empty hashes', () => {
    expect(parseRoute('')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#/nope')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#//settings')).toBe('settings');
  });

  it('round-trips route ids', () => {
    expect(routeToHash('tasks')).toBe('#/tasks');
    expect(parseRoute(routeToHash('settings'))).toBe('settings');
    expect(isRouteId('home')).toBe(true);
    expect(isRouteId('nope')).toBe(false);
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
    expect(pluralize(0, 'task')).toBe('0 tasks');
    expect(pluralize(1, 'task')).toBe('1 task');
    expect(pluralize(2, 'task')).toBe('2 tasks');
  });
});
