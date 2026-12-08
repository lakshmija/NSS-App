import type { IconName } from '../../shared/icons';

export type ModuleRoute = 'finance' | 'reports';

export interface ModulePlaceholder {
  route: ModuleRoute;
  title: string;
  icon: IconName;
  milestone: string;
  summary: string;
  bullets: readonly string[];
}

export const MODULE_PLACEHOLDERS: Record<ModuleRoute, ModulePlaceholder> = {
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
