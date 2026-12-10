/**
 * Runtime validation for data crossing a boundary: settings forms, IndexedDB
 * rows and user-supplied prescribed-definition imports. TypeScript types alone
 * are not validation.
 */
import { z } from 'zod';
import { ACTIVITY_TYPES, DEFINITION_SOURCES } from '../domain/action-plan';
import { BACKUP_APP_ID, BACKUP_FORMAT_VERSION } from '../domain/backup';
import { ATTENDANCE_STATUSES } from '../domain/attendance';
import {
  FUNDING_CATEGORIES,
  TRANSACTION_DIRECTIONS,
  TRANSACTION_KINDS,
  normalizeExpenseCategoryName,
} from '../domain/finance';
import {
  STUDENT_ENROLLMENT_STATUSES,
  normalizeEnrollmentNumber,
} from '../domain/student';
import { UNIT_PROFILE_ID } from '../domain/settings';
import { isDateOnly } from '../shared/date';
import { MAX_DURATION_MINUTES } from '../shared/duration';
import { MAX_AMOUNT_PAISE } from '../shared/money';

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
    fundingCategory: z.enum(FUNDING_CATEGORIES).nullable(),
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
    description: z.string().trim().max(500).default(''),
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
    description: z.string().trim().max(500).default(''),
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

const fundingCategorySchema = z.enum(FUNDING_CATEGORIES);
const transactionDirectionSchema = z.enum(TRANSACTION_DIRECTIONS);
const transactionKindSchema = z.enum(TRANSACTION_KINDS);

const financeText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`);

const paiseSchema = z
  .number()
  .int('Enter money as whole paise.')
  .min(1, 'Enter an amount greater than zero.')
  .max(MAX_AMOUNT_PAISE, 'That amount is too large.');

const optionalPaiseSchema = z
  .number()
  .int('Enter money as whole paise.')
  .min(0, 'Enter a non-negative amount.')
  .max(MAX_AMOUNT_PAISE, 'That amount is too large.')
  .nullable();

const optionalQuantitySchema = z
  .number()
  .int('Enter a whole quantity.')
  .min(0, 'Enter a non-negative quantity.')
  .max(1_000_000, 'That quantity is too large.')
  .nullable();

export const expenseCategoryInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Enter an expense-category name.')
      .max(80),
  })
  .strict();

export const expenseCategorySchema = expenseCategoryInputSchema
  .extend({
    id: z.string().min(1),
    normalizedName: z.string().min(1).max(80),
    active: z.boolean(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.normalizedName !== normalizeExpenseCategoryName(value.name)) {
      context.addIssue({
        code: 'custom',
        path: ['normalizedName'],
        message: 'The normalized expense-category name is inconsistent.',
      });
    }
  });

const transactionFieldsSchema = z
  .object({
    academicYearId: z.string().min(1),
    direction: transactionDirectionSchema,
    amountPaise: paiseSchema,
    transactionDate: dateOnlySchema,
    fundingCategory: fundingCategorySchema,
    expenseCategoryId: z.string().min(1).nullable(),
    activityId: z.string().min(1).nullable(),
    sessionId: z.string().min(1).nullable().default(null),
    description: financeText(500, 'Description'),
    referenceNumber: financeText(120, 'Reference number'),
    counterparty: financeText(160, 'Payee or received-from'),
    paymentMode: financeText(80, 'Payment mode'),
    notes: financeText(1000, 'Notes'),
  })
  .strict();

function refineStandardTransaction(
  value: {
    direction: 'incoming' | 'outgoing';
    expenseCategoryId: string | null;
    activityId: string | null;
    sessionId: string | null;
  },
  context: z.RefinementCtx,
): void {
  if (value.direction === 'outgoing' && value.expenseCategoryId === null) {
    context.addIssue({
      code: 'custom',
      path: ['expenseCategoryId'],
      message: 'Choose an expense category for an outgoing transaction.',
    });
  }
  if (value.direction === 'incoming' && value.expenseCategoryId !== null) {
    context.addIssue({
      code: 'custom',
      path: ['expenseCategoryId'],
      message: 'An incoming transaction cannot carry an expense category.',
    });
  }
  if (value.sessionId !== null && value.activityId === null) {
    context.addIssue({
      code: 'custom',
      path: ['sessionId'],
      message: 'A session-linked transaction must also link its activity.',
    });
  }
}

export const financialTransactionInputSchema =
  transactionFieldsSchema.superRefine(refineStandardTransaction);

export type ValidatedFinancialTransactionInput = z.infer<
  typeof financialTransactionInputSchema
>;

export const transactionReplacementInputSchema = transactionFieldsSchema
  .omit({ academicYearId: true })
  .strict()
  .superRefine(refineStandardTransaction);

const transactionCorrectionFieldsSchema = z
  .object({
    originalTransactionId: z.string().min(1),
    reason: z
      .string()
      .trim()
      .min(1, 'Enter the reason for the correction.')
      .max(500),
    correctionDate: dateOnlySchema,
    correctionReference: z
      .string()
      .trim()
      .min(1, 'Enter a correction reference.')
      .max(120),
    replacement: transactionReplacementInputSchema,
  })
  .strict();

export const transactionCorrectionInputSchema =
  transactionCorrectionFieldsSchema;

export type ValidatedTransactionCorrectionInput = z.infer<
  typeof transactionCorrectionInputSchema
>;

const financialTransactionFieldsSchema = transactionFieldsSchema
  .extend({
    id: z.string().min(1),
    kind: transactionKindSchema,
    reversesTransactionId: z.string().min(1).nullable(),
    replacementForTransactionId: z.string().min(1).nullable(),
    correctionReason: z.string().trim().min(1).max(500).nullable(),
    correctionDate: dateOnlySchema.nullable(),
    correctionReference: z.string().trim().min(1).max(120).nullable(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind === 'standard') {
      refineStandardTransaction(value, context);
      if (value.reversesTransactionId !== null) {
        context.addIssue({
          code: 'custom',
          path: ['reversesTransactionId'],
          message: 'Only a reversal or adjustment row can reference an original.',
        });
      }
    } else {
      if (value.reversesTransactionId === null) {
        context.addIssue({
          code: 'custom',
          path: ['reversesTransactionId'],
          message: 'A correction row must reference the original transaction.',
        });
      }
      if (value.replacementForTransactionId !== null) {
        context.addIssue({
          code: 'custom',
          path: ['replacementForTransactionId'],
          message: 'A correction row cannot be a replacement row.',
        });
      }
    }
    if (
      value.kind !== 'standard' ||
      value.replacementForTransactionId !== null
    ) {
      if (!value.correctionReason) {
        context.addIssue({
          code: 'custom',
          path: ['correctionReason'],
          message: 'Correction entries require a reason.',
        });
      }
      if (!value.correctionDate) {
        context.addIssue({
          code: 'custom',
          path: ['correctionDate'],
          message: 'Correction entries require a correction date.',
        });
      }
      if (!value.correctionReference) {
        context.addIssue({
          code: 'custom',
          path: ['correctionReference'],
          message: 'Correction entries require a reference.',
        });
      }
    }
  });

export const financialTransactionSchema = financialTransactionFieldsSchema;

const fundraiserFieldsSchema = z
  .object({
    mainActivityId: z.string().min(1),
    couponsIssued: optionalQuantitySchema,
    couponsSold: optionalQuantitySchema,
    couponsReturnedUnsold: optionalQuantitySchema,
    ticketPricePaise: optionalPaiseSchema,
    collectionAmountPaise: optionalPaiseSchema,
    notes: financeText(1000, 'Notes'),
  })
  .strict();

function refineFundraiserQuantities(
  value: {
    couponsIssued: number | null;
    couponsSold: number | null;
    couponsReturnedUnsold: number | null;
  },
  context: z.RefinementCtx,
): void {
  if (
    value.couponsIssued !== null &&
    value.couponsSold !== null &&
    value.couponsReturnedUnsold !== null &&
    value.couponsSold + value.couponsReturnedUnsold > value.couponsIssued
  ) {
    context.addIssue({
      code: 'custom',
      path: ['couponsSold'],
      message:
        'Sold plus returned-unsold coupons cannot be greater than the number issued.',
    });
  }
}

export const fundraiserDetailInputSchema =
  fundraiserFieldsSchema.superRefine(refineFundraiserQuantities);

export type ValidatedFundraiserDetailInput = z.infer<
  typeof fundraiserDetailInputSchema
>;

export const fundraiserDetailSchema = fundraiserFieldsSchema
  .extend({
    id: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .superRefine(refineFundraiserQuantities);

/**
 * Versioned full-backup file: every domain table plus the database schema
 * version, as produced by the backup feature. The shape is strict so a backup
 * from a different app version or format cannot be half-applied.
 */
const isoInstantSchema = z.string().min(1).superRefine((value, context) => {
  if (Number.isNaN(Date.parse(value))) {
    context.addIssue({
      code: 'custom',
      path: [],
      message: 'Exported at must be a valid ISO-8601 instant.',
    });
  }
});

export const backupFileSchema = z
  .object({
    app: z.string().min(1),
    version: z.number().int(),
    exportedAt: isoInstantSchema,
    schemaVersion: z.number().int().min(1),
    tables: z
      .object({
        settings: z.array(unitProfileSchema),
        academicYears: z.array(academicYearSchema),
        actionPlans: z.array(actionPlanSchema),
        activityDefinitions: z.array(activityDefinitionSchema),
        activities: z.array(activitySchema),
        activitySessions: z.array(activitySessionSchema),
        students: z.array(studentSchema),
        studentEnrollments: z.array(studentEnrollmentSchema),
        activityAttendance: z.array(activityAttendanceSchema),
        meetings: z.array(meetingSchema),
        meetingAttendance: z.array(meetingAttendanceSchema),
        expenseCategories: z.array(expenseCategorySchema),
        financialTransactions: z.array(financialTransactionSchema),
        fundraiserDetails: z.array(fundraiserDetailSchema),
      })
      .strict(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.app !== BACKUP_APP_ID) {
      context.addIssue({
        code: 'custom',
        path: ['app'],
        message: `Backup app must be ${BACKUP_APP_ID}.`,
      });
    }
    if (value.version !== BACKUP_FORMAT_VERSION) {
      context.addIssue({
        code: 'custom',
        path: ['version'],
        message: `Backup version must be ${BACKUP_FORMAT_VERSION}.`,
      });
    }
  });

export type ValidatedBackupFile = z.infer<typeof backupFileSchema>;
