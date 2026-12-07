/**
 * Runtime validation for data crossing a boundary: settings forms, IndexedDB
 * rows and (later) imports/restores. TypeScript types alone are not validation.
 */
import { z } from 'zod';
import { UNIT_PROFILE_ID } from '../domain/settings';

const profileText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`);

export const unitProfileInputSchema = z.object({
  schoolName: profileText(160, 'School name'),
  nssUnitNumber: profileText(40, 'NSS unit number'),
  programmeOfficerName: profileText(120, 'Programme Officer name'),
  reportHeaderNote: profileText(300, 'Report header note'),
});

export const unitProfileSchema = unitProfileInputSchema.extend({
  id: z.literal(UNIT_PROFILE_ID),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type ValidatedUnitProfileInput = z.infer<typeof unitProfileInputSchema>;
