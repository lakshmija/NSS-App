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
  { route: 'activities', label: 'Activities', icon: 'eventAvailable' },
  { route: 'attendance', label: 'Attendance', icon: 'groups' },
  { route: 'more', label: 'More', icon: 'moreHoriz' },
];

export const SECONDARY_NAV: readonly SecondaryNavItem[] = [
  {
    route: 'action-plan',
    label: 'Action Plan',
    icon: 'assignment',
    milestone: 'Year',
    support: 'Annual targets and prescribed activity lines',
  },
  {
    route: 'students',
    label: 'Students',
    icon: 'groups',
    milestone: 'Register',
    support: 'Student register, import and enrolments',
  },
  {
    route: 'reports',
    label: 'Reports',
    icon: 'description',
    milestone: 'Reports',
    support: 'Choose the sections and export on this device',
  },
  {
    route: 'finance',
    label: 'Finance',
    icon: 'accountBalanceWallet',
    milestone: 'Ledger',
    support: 'Incoming funds, expenses and corrections',
  },
  {
    route: 'settings',
    label: 'Settings',
    icon: 'settings',
    milestone: 'Setup',
    support: 'Unit profile, appearance, storage and backup',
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
