/**
 * Runtime validation for data crossing a boundary: settings forms, IndexedDB
 * rows and user-supplied prescribed-definition imports. TypeScript types alone
 * are not validation.
 */
import { z } from 'zod';
import { ACTIVITY_TYPES, DEFINITION_SOURCES } from '../domain/action-plan';
import { UNIT_PROFILE_ID } from '../domain/settings';
import { isDateOnly } from '../shared/date';
import { MAX_DURATION_MINUTES } from '../shared/duration';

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

const activityTypeSchema = z.enum(ACTIVITY_TYPES);
const definitionSourceSchema = z.enum(DEFINITION_SOURCES);

const dateOnlySchema = z
  .string()
  .trim()
  .refine(isDateOnly, 'Use a real date in YYYY-MM-DD format.');

const minutesSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_DURATION_MINUTES);

const nullableMinutesSchema = minutesSchema.nullable();

export const academicYearInputSchema = z
  .object({
    label: z.string().trim().min(1, 'Enter an academic-year label.').max(80),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    copyFromYearId: z.string().trim().min(1).nullable().optional(),
  })
  .strict()
  .refine((value) => value.endDate > value.startDate, {
    path: ['endDate'],
    message: 'End date must be after the start date.',
  });

export type ValidatedAcademicYearInput = z.infer<
  typeof academicYearInputSchema
>;

export const academicYearSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().trim().min(1).max(80),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    status: z.enum(['active', 'archived']),
    archivedAt: z.string().min(1).optional(),
    correctionReason: z.string().trim().min(1).max(300).optional(),
    correctedAt: z.string().min(1).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .refine((value) => value.endDate > value.startDate, {
    path: ['endDate'],
    message: 'End date must be after the start date.',
  });

export const typeTargetsSchema = z
  .object({
    orientation: minutesSchema,
    community_service: minutesSchema,
    campus_activities: minutesSchema,
  })
  .strict();

export const actionPlanSchema = z
  .object({
    id: z.string().min(1),
    academicYearId: z.string().min(1),
    copiedFromPlanId: z.string().min(1).nullable(),
    typeTargets: typeTargetsSchema,
    notes: z.string().max(2000),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

export const activityDefinitionSchema = z
  .object({
    id: z.string().min(1),
    actionPlanId: z.string().min(1),
    source: definitionSourceSchema,
    prescribedKey: z.string().trim().min(1).max(80).nullable(),
    activityType: activityTypeSchema,
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(500),
    targetMinutes: nullableMinutesSchema,
    sortOrder: z.number().int().min(0),
    locked: z.boolean(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.source === 'prescribed' && !value.locked) {
      context.addIssue({
        code: 'custom',
        path: ['locked'],
        message: 'Prescribed definitions must be locked.',
      });
    }
    if (value.source === 'custom' && value.locked) {
      context.addIssue({
        code: 'custom',
        path: ['locked'],
        message: 'Custom definitions must not be locked.',
      });
    }
    if (value.source === 'prescribed' && !value.prescribedKey) {
      context.addIssue({
        code: 'custom',
        path: ['prescribedKey'],
        message: 'Prescribed definitions require a stable key.',
      });
    }
    if (value.source === 'custom' && value.prescribedKey !== null) {
      context.addIssue({
        code: 'custom',
        path: ['prescribedKey'],
        message: 'Custom definitions cannot carry a prescribed key.',
      });
    }
  });

const activityStatusSchema = z.enum(['active', 'archived']);
export const activitySchema = z
  .object({
    id: z.string().min(1),
    actionPlanId: z.string().min(1),
    parentActivityId: z.string().min(1).nullable(),
    definitionId: z.string().min(1).nullable(),
    source: definitionSourceSchema,
    prescribedKey: z.string().trim().min(1).max(80).nullable(),
    activityType: activityTypeSchema,
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(500),
    status: activityStatusSchema,
    targetMinutes: nullableMinutesSchema,
    sortOrder: z.number().int().min(0),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

export type ActivityRow = z.infer<typeof activitySchema>;

export const activitySessionSchema = z
  .object({
    id: z.string().min(1),
    activityId: z.string().min(1),
    date: dateOnlySchema,
    minutes: z
      .number()
      .int()
      .min(1, 'A session needs at least one minute.')
      .max(MAX_DURATION_MINUTES),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

export type ActivitySessionRow = z.infer<typeof activitySessionSchema>;

export const sessionInputSchema = z
  .object({
    date: dateOnlySchema,
    minutes: z
      .number()
      .int()
      .min(1, 'A session needs at least one minute.')
      .max(MAX_DURATION_MINUTES),
  })
  .strict();

export type SessionInput = z.infer<typeof sessionInputSchema>;

export const activityInputSchema = z
  .object({
    actionPlanId: z.string().min(1),
    parentActivityId: z.string().min(1).nullable(),
    definitionId: z.string().min(1).nullable(),
    source: definitionSourceSchema,
    prescribedKey: z.string().trim().min(1).max(80).nullable(),
    activityType: activityTypeSchema,
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(500),
    targetMinutes: nullableMinutesSchema,
    sortOrder: z.number().int().min(0).optional(),
  })
  .strict();

export type ActivityInputRow = z.infer<typeof activityInputSchema>;

export const customDefinitionFieldsSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a custom activity name.').max(160),
    activityType: activityTypeSchema,
    description: z.string().trim().max(500),
  })
  .strict();

export const customDefinitionInputSchema = customDefinitionFieldsSchema.extend({
  targetMinutes: nullableMinutesSchema,
});

export const planTargetsInputSchema = z
  .object({
    orientation: z.string().trim().max(20),
    community_service: z.string().trim().max(20),
    campus_activities: z.string().trim().max(20),
  })
  .strict();

export const prescribedDefinitionImportSchema = z
  .object({
    version: z.literal(1),
    definitions: z
      .array(
        z
          .object({
            key: z
              .string()
              .trim()
              .min(1, 'Every prescribed definition needs a stable key.')
              .max(80)
              .regex(
                /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
                'Keys may contain letters, numbers, dots, underscores and hyphens.',
              ),
            name: z.string().trim().min(1).max(160),
            activityType: activityTypeSchema,
            targetHours: z.number().finite().min(0).max(10_000).optional(),
            description: z.string().trim().max(500).optional(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    value.definitions.forEach((definition, index) => {
      const key = definition.key.toLowerCase();
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['definitions', index, 'key'],
          message: `Duplicate prescribed key "${definition.key}".`,
        });
      }
      seen.add(key);
    });
  });

export type PrescribedDefinitionImport = z.infer<
  typeof prescribedDefinitionImportSchema
>;
