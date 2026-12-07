import type { IconName } from '../../shared/icons';

export type ModuleRoute =
  | 'action-plan'
  | 'activities'
  | 'students'
  | 'attendance'
  | 'finance'
  | 'reports';

export interface ModulePlaceholder {
  route: ModuleRoute;
  title: string;
  icon: IconName;
  milestone: string;
  summary: string;
  bullets: readonly string[];
}

export const MODULE_PLACEHOLDERS: Record<ModuleRoute, ModulePlaceholder> = {
  'action-plan': {
    route: 'action-plan',
    title: 'Action Plan',
    icon: 'assignment',
    milestone: 'M2',
    summary:
      'Academic years, the annual plan, prescribed and custom definitions, and targets.',
    bullets: [
      'Create explicit academic years with start and end dates.',
      'Copy a prior year plan without changing the source.',
      'Keep prescribed definitions read-only and label custom ones.',
      'Enter decimal-hour targets, stored as whole minutes.',
    ],
  },
  activities: {
    route: 'activities',
    title: 'Activities',
    icon: 'eventAvailable',
    milestone: 'M3',
    summary:
      'Main events, two-level subactivities and dated sessions with activity hours.',
    bullets: [
      'Enforce exactly two hierarchy levels.',
      'Record multiple dated sessions per activity.',
      'Count parent and child sessions separately by design.',
      'Reconcile the activity register with the dashboard.',
    ],
  },
  students: {
    route: 'students',
    title: 'Students',
    icon: 'groups',
    milestone: 'M4',
    summary:
      'Stable student identities, year-specific enrolments and validated imports.',
    bullets: [
      'Keep two consecutive batches active at once.',
      'Preserve grade and stream history in yearly enrolments.',
      'Reject duplicate enrollment numbers with a clear conflict.',
      'Preview Excel imports before committing anything.',
    ],
  },
  attendance: {
    route: 'attendance',
    title: 'Attendance',
    icon: 'calendarMonth',
    milestone: 'M4',
    summary:
      'Present or absent attendance for subactivity sessions and regular meetings.',
    bullets: [
      'Keep attendance unique per student and session.',
      'Never record attendance against a main activity.',
      'Keep meeting attendance separate from activity attendance.',
      'Never change activity hours when attendance changes.',
    ],
  },
  finance: {
    route: 'finance',
    title: 'Finance',
    icon: 'accountBalanceWallet',
    milestone: 'M6',
    summary:
      'Incoming and outgoing transactions with fund categories and audit-safe corrections.',
    bullets: [
      'Store integer paise, never floating-point rupees.',
      'Inherit one funding category from the main event.',
      'Correct posted entries with reversal and replacement rows.',
      'Show incoming, outgoing and category totals — never a bank balance.',
    ],
  },
  reports: {
    route: 'reports',
    title: 'Reports',
    icon: 'description',
    milestone: 'M7',
    summary:
      'Printable PDF and spreadsheet reports built from the same domain calculations.',
    bullets: [
      'Use the configured school, unit and officer header fields.',
      'Print applied filters with every report.',
      'Include signature and school-seal space in PDFs.',
      'Export numeric values, not screenshots.',
    ],
  },
};

export function getModulePlaceholder(
  route: string,
): ModulePlaceholder | null {
  return route in MODULE_PLACEHOLDERS
    ? MODULE_PLACEHOLDERS[route as ModuleRoute]
    : null;
}
