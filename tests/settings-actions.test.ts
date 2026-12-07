import { describe, expect, it } from 'vitest';
import type { SettingsRepository } from '../src/data/settings-repository';
import type { UnitProfile } from '../src/domain/settings';
import { saveSettingsProfile } from '../src/features/settings/settings-actions';

const profile: UnitProfile = {
  id: 'unit-profile',
  schoolName: 'School',
  nssUnitNumber: 'Unit 1',
  programmeOfficerName: 'Officer',
  reportHeaderNote: '',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
};

function repositoryWith(
  save: SettingsRepository['save'],
): SettingsRepository {
  return {
    load: async () => profile,
    save,
    clear: async () => {},
  };
}

const validInput = {
  schoolName: 'School',
  nssUnitNumber: 'Unit 1',
  programmeOfficerName: 'Officer',
  reportHeaderNote: '',
};

describe('saveSettingsProfile', () => {
  it('returns a visible validation failure at the form boundary', async () => {
    const result = await saveSettingsProfile(
      repositoryWith(async () => profile),
      { ...validInput, schoolName: 'x'.repeat(161) },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('Check the highlighted fields');
    expect(result.fieldErrors.schoolName).toContain('160 characters');
  });

  it('turns a repository rejection into a failure, never a success', async () => {
    const result = await saveSettingsProfile(
      repositoryWith(async () => {
        throw new Error('QuotaExceededError');
      }),
      validInput,
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('were not saved');
    expect(result.message).toContain('nothing was changed');
  });

  it('returns the committed profile on success', async () => {
    const result = await saveSettingsProfile(
      repositoryWith(async (input) => ({ ...profile, ...input })),
      validInput,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.schoolName).toBe('School');
  });
});
