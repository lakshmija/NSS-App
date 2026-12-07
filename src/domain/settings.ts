/**
 * Unit profile and settings domain types.
 *
 * This module is pure: no DOM, browser or database imports. The repository
 * maps persisted rows to these types and validates unknown data at the edge.
 */

export const UNIT_PROFILE_ID = 'unit-profile' as const;

export interface UnitProfile {
  id: typeof UNIT_PROFILE_ID;
  schoolName: string;
  nssUnitNumber: string;
  programmeOfficerName: string;
  /** Optional extra line shown in future report headers. */
  reportHeaderNote: string;
  createdAt: string;
  updatedAt: string;
}

export type UnitProfileInput = Pick<
  UnitProfile,
  | 'schoolName'
  | 'nssUnitNumber'
  | 'programmeOfficerName'
  | 'reportHeaderNote'
>;

export const EMPTY_UNIT_PROFILE_INPUT: UnitProfileInput = {
  schoolName: '',
  nssUnitNumber: '',
  programmeOfficerName: '',
  reportHeaderNote: '',
};

/** A new, unsaved profile. The repository replaces this on first save. */
export function createDefaultUnitProfile(
  now: string = new Date().toISOString(),
): UnitProfile {
  return {
    id: UNIT_PROFILE_ID,
    ...EMPTY_UNIT_PROFILE_INPUT,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * The profile is "configured" only when the three report-header identity fields
 * have values. A blank report note is valid.
 */
export function isUnitProfileConfigured(
  profile: UnitProfileInput,
): boolean {
  return Boolean(
    profile.schoolName.trim() &&
      profile.nssUnitNumber.trim() &&
      profile.programmeOfficerName.trim(),
  );
}

export function unitProfileHeading(profile: UnitProfileInput): string {
  const school = profile.schoolName.trim();
  return school || 'NSS Officer Desk';
}
