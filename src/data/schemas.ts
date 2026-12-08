/**
 * Runtime validation for data crossing a boundary: settings forms, IndexedDB
 * rows and user-supplied prescribed-definition imports. TypeScript types alone
 * are not validation.
 */
import { z } from 'zod';
import { ACTIVITY_TYPES, DEFINITION_SOURCES } from '../domain/action-plan';
import { ATTENDANCE_STATUSES } from '../domain/attendance';
import {
  STUDENT_ENROLLMENT_STATUSES,
  normalizeEnrollmentNumber,
} from '../domain/student';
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

const studentText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`);

export const studentInputSchema = z
  .object({
    enrollmentNumber: studentText(60, 'Enrollment number').pipe(
      z.string().min(1, 'Enter an enrollment number.'),
    ),
    applicationNumber: studentText(60, 'Application number'),
    name: studentText(160, 'Student name').pipe(
      z.string().min(1, 'Enter the student name.'),
    ),
    phone: studentText(30, 'Phone number'),
    dateOfBirth: dateOnlySchema.nullable(),
    gender: studentText(40, 'Gender'),
    bloodType: studentText(20, 'Blood type'),
    nssEnrollmentDate: dateOnlySchema.nullable(),
  })
  .strict();

export type ValidatedStudentInput = z.infer<typeof studentInputSchema>;

export const studentSchema = studentInputSchema
  .extend({
    id: z.string().min(1),
    normalizedEnrollmentNumber: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.normalizedEnrollmentNumber !==
      normalizeEnrollmentNumber(value.enrollmentNumber)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['normalizedEnrollmentNumber'],
        message: 'The normalized enrollment number is inconsistent.',
      });
    }
  });

const enrollmentFieldsSchema = z
  .object({
    academicYearId: z.string().min(1),
    batchLabel: studentText(60, 'Batch label').pipe(
      z.string().min(1, 'Enter a batch label.'),
    ),
    grade: studentText(40, 'Grade'),
    stream: studentText(80, 'Stream'),
    status: z.enum(STUDENT_ENROLLMENT_STATUSES),
    startDate: dateOnlySchema.nullable(),
    endDate: dateOnlySchema.nullable(),
  })
  .strict();

function refineEnrollmentDates(
  value: {
    startDate: string | null;
    endDate: string | null;
  },
  context: z.RefinementCtx,
): void {
  if (
    value.startDate !== null &&
    value.endDate !== null &&
    value.endDate < value.startDate
  ) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'Enrollment end date must not be before the start date.',
    });
  }
}

export const enrollmentInputSchema =
  enrollmentFieldsSchema.superRefine(refineEnrollmentDates);

export type ValidatedEnrollmentInput = z.infer<typeof enrollmentInputSchema>;

export const studentEnrollmentSchema = enrollmentFieldsSchema
  .extend({
    id: z.string().min(1),
    studentId: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .superRefine(refineEnrollmentDates);

export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);

export const activityAttendanceInputSchema = z
  .object({
    sessionId: z.string().min(1),
    studentId: z.string().min(1),
    status: attendanceStatusSchema,
  })
  .strict();

export const activityAttendanceSchema = z
  .object({
    id: z.string().min(1),
    sessionId: z.string().min(1),
    studentId: z.string().min(1),
    status: attendanceStatusSchema,
    recordedAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

const meetingText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`);

const optionalPositiveMinutes = z
  .number()
  .int()
  .min(1, 'A meeting duration must be at least one minute.')
  .max(MAX_DURATION_MINUTES)
  .nullable();

const meetingFieldsSchema = z
  .object({
    academicYearId: z.string().min(1),
    date: dateOnlySchema,
    title: meetingText(160, 'Meeting title').pipe(
      z.string().min(1, 'Enter a meeting title.'),
    ),
    description: meetingText(500, 'Meeting description'),
    durationMinutes: optionalPositiveMinutes,
    linkedActivityId: z.string().min(1).nullable(),
    linkedSessionId: z.string().min(1).nullable(),
    contributesToPlan: z.boolean(),
    awardsStudentHours: z.boolean(),
  })
  .strict();

function refineMeetingFlags(
  value: {
    durationMinutes: number | null;
    linkedActivityId: string | null;
    linkedSessionId: string | null;
    contributesToPlan: boolean;
    awardsStudentHours: boolean;
  },
  context: z.RefinementCtx,
): void {
  if (value.linkedSessionId !== null && value.linkedActivityId === null) {
    context.addIssue({
      code: 'custom',
      path: ['linkedSessionId'],
      message: 'Choose a linked activity before linking a session.',
    });
  }
  if (value.contributesToPlan) {
    if (value.linkedActivityId === null) {
      context.addIssue({
        code: 'custom',
        path: ['contributesToPlan'],
        message: 'Only a linked meeting can contribute to plan hours.',
      });
    }
    if (value.durationMinutes === null) {
      context.addIssue({
        code: 'custom',
        path: ['contributesToPlan'],
        message: 'Enter a duration before contributing to plan hours.',
      });
    }
  }
  if (value.awardsStudentHours && value.durationMinutes === null) {
    context.addIssue({
      code: 'custom',
      path: ['awardsStudentHours'],
      message: 'Enter a duration before awarding student hours.',
    });
  }
}

export const meetingInputSchema =
  meetingFieldsSchema.superRefine(refineMeetingFlags);

export type ValidatedMeetingInput = z.infer<typeof meetingInputSchema>;

export const meetingSchema = meetingFieldsSchema
  .extend({
    id: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .superRefine(refineMeetingFlags);

export const meetingAttendanceInputSchema = z
  .object({
    meetingId: z.string().min(1),
    studentId: z.string().min(1),
    status: attendanceStatusSchema,
  })
  .strict();

export const meetingAttendanceSchema = z
  .object({
    id: z.string().min(1),
    meetingId: z.string().min(1),
    studentId: z.string().min(1),
    status: attendanceStatusSchema,
    recordedAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();
