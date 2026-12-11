import { describe, expect, it } from 'vitest';
import {
  isReportLanguage,
  reportText,
} from '../src/shared/report-language';
import { columnLabel } from '../src/features/exports/export-document';

describe('report language', () => {
  it('renders English, Malayalam and both forms', () => {
    expect(reportText('date', 'en')).toBe('Date');
    expect(reportText('date', 'ml')).toBe('തീയതി');
    expect(reportText('date', 'both')).toBe('Date / തീയതി');
    expect(reportText('hours', 'both')).toBe('Hours / മണിക്കൂർ');
    expect(reportText('studentReport', 'ml')).toBe('വിദ്യാർത്ഥി റിപ്പോർട്ട്');
  });

  it('accepts only the known languages', () => {
    expect(isReportLanguage('en')).toBe(true);
    expect(isReportLanguage('ml')).toBe(true);
    expect(isReportLanguage('both')).toBe(true);
    expect(isReportLanguage('fr')).toBe(false);
    expect(isReportLanguage(undefined)).toBe(false);
  });

  it('labels Excel columns in the requested language', () => {
    const column = { key: 'hours', label: 'Hours', labelMl: 'മണിക്കൂർ', kind: 'number' as const };
    expect(columnLabel(column, 'en')).toBe('Hours');
    expect(columnLabel(column, 'ml')).toBe('മണിക്കൂർ');
    expect(columnLabel(column, 'both')).toBe('Hours / മണിക്കൂർ');
    expect(columnLabel({ key: 'x', label: 'X', kind: 'text' as const }, 'ml')).toBe('X');
  });
});
