import type { IconName } from '../shared/icons';
import {
  isSecondaryRoute,
  type RouteId,
  type SecondaryRoute,
} from './route';

export interface NavItem {
  route: RouteId;
  label: string;
  icon: IconName;
}

export interface SecondaryNavItem {
  route: SecondaryRoute;
  label: string;
  icon: IconName;
  milestone: string;
  support: string;
}

export const PRIMARY_NAV: readonly NavItem[] = [
  { route: 'dashboard', label: 'Home', icon: 'dashboard' },
  { route: 'action-plan', label: 'Plan', icon: 'assignment' },
  { route: 'activities', label: 'Activities', icon: 'eventAvailable' },
  { route: 'students', label: 'Students', icon: 'groups' },
  { route: 'more', label: 'More', icon: 'moreHoriz' },
];

export const SECONDARY_NAV: readonly SecondaryNavItem[] = [
  {
    route: 'attendance',
    label: 'Attendance',
    icon: 'calendarMonth',
    milestone: 'M4',
    support: 'Session and meeting attendance registers',
  },
  {
    route: 'finance',
    label: 'Finance',
    icon: 'accountBalanceWallet',
    milestone: 'M6',
    support: 'Incoming funds, expenses and audit-safe corrections',
  },
  {
    route: 'reports',
    label: 'Reports',
    icon: 'description',
    milestone: 'M5',
    support: 'Student activity hours, session attendance and meeting reports',
  },
  {
    route: 'settings',
    label: 'Settings',
    icon: 'settings',
    milestone: 'M1',
    support: 'Unit profile, appearance and local storage',
  },
];

export const ROUTE_TITLES: Record<RouteId, string> = {
  dashboard: 'NSS Officer Desk',
  'action-plan': 'Action Plan',
  activities: 'Activities',
  students: 'Students',
  attendance: 'Attendance',
  finance: 'Finance',
  reports: 'Reports',
  more: 'More',
  settings: 'Settings',
};

/** "More" stays highlighted while a secondary destination is open. */
export function isNavItemActive(item: RouteId, current: RouteId): boolean {
  if (item === 'more') {
    return current === 'more' || isSecondaryRoute(current);
  }
  return item === current;
}
