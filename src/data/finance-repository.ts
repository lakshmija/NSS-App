/**
 * Finance repository: expense categories, the immutable ledger, audit-safe
 * corrections and optional fundraiser details.
 *
 * Invariants enforced here even when the UI is bypassed:
 * - money is positive integer paise; zero and negative amounts are rejected;
 * - every ledger row belongs to an editable academic year and a real date;
 * - a standard outgoing row requires an active expense category;
 * - a transaction linked to an assigned event must use the event's funding
 *   category; subactivities inherit it and can never disagree with the parent;
 * - posted rows are never edited or deleted; a correction posts a reversal and a
 *   replacement in one transaction, retaining the original and audit fields;
 * - fundraiser details are optional and arithmetic is checked only when the
 *   relevant quantities are present.
 */
import type { NssDatabase } from './db';
import {
  academicYearSchema,
  actionPlanSchema,
  activitySchema,
  activitySessionSchema,
  expenseCategoryInputSchema,
  expenseCategorySchema,
  financialTransactionInputSchema,
  financialTransactionSchema,
  fundraiserDetailInputSchema,
  fundraiserDetailSchema,
  transactionCorrectionInputSchema,
} from './schemas';
import type { AcademicYear, ActionPlan } from '../domain/action-plan';
import type { Activity } from '../domain/activity';
import {
  FUNDING_CATEGORIES,
  normalizeExpenseCategoryName,
  type ExpenseCategory,
  type ExpenseCategoryInput,
  type FinancialTransaction,
  type FinancialTransactionInput,
  type FundingCategory,
  type FundraiserDetail,
  type FundraiserDetailInput,
  type TransactionCorrectionInput,
  type TransactionDirection,
} from '../domain/finance';

export type FinanceErrorCode =
  | 'not-found'
  | 'invalid-input'
  | 'invalid-date'
  | 'archived-year'
  | 'archived-activity'
  | 'funding-mismatch'
  | 'funding-child'
  | 'session-mismatch'
  | 'duplicate-session-fund'
  | 'duplicate-expense-category'
  | 'expense-category-inactive'
  | 'already-corrected'
  | 'correction-not-allowed';

export class FinanceRepositoryError extends Error {
  constructor(
    readonly code: FinanceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FinanceRepositoryError';
  }
}

export interface TransactionCorrectionResult {
  reversal: FinancialTransaction;
  replacement: FinancialTransaction;
}

export interface FinanceRepository {
  listExpenseCategories(): Promise<ExpenseCategory[]>;
  createExpenseCategory(input: ExpenseCategoryInput): Promise<ExpenseCategory>;
  renameExpenseCategory(
    id: string,
    input: ExpenseCategoryInput,
  ): Promise<ExpenseCategory>;
  setExpenseCategoryActive(
    id: string,
    active: boolean,
  ): Promise<ExpenseCategory>;
  listTransactions(academicYearId?: string): Promise<FinancialTransaction[]>;
  postTransaction(input: FinancialTransactionInput): Promise<FinancialTransaction>;
  postCorrection(
    input: TransactionCorrectionInput,
  ): Promise<TransactionCorrectionResult>;
  listFundraiserDetails(): Promise<FundraiserDetail[]>;
  getFundraiserDetail(mainActivityId: string): Promise<FundraiserDetail | null>;
  saveFundraiserDetail(input: FundraiserDetailInput): Promise<FundraiserDetail>;
}

export interface FinanceRepositoryOptions {
  now?: () => string;
  newId?: () => string;
}

function invalidStoredData(): FinanceRepositoryError {
  return new FinanceRepositoryError(
    'invalid-input',
    'Stored finance data is unreadable. Nothing was changed.',
  );
}

function oppositeDirection(
  direction: TransactionDirection,
): TransactionDirection {
  return direction === 'incoming' ? 'outgoing' : 'incoming';
}

export function createFinanceRepository(
  db: NssDatabase,
  options: FinanceRepositoryOptions = {},
): FinanceRepository {
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => crypto.randomUUID());

  async function readYear(id: string): Promise<AcademicYear> {
    const raw: unknown = await db.academicYears.get(id);
    if (raw === undefined) {
      throw new FinanceRepositoryError(
        'not-found',
        'That academic year no longer exists.',
      );
    }
    const parsed = academicYearSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readEditableYear(id: string): Promise<AcademicYear> {
    const year = await readYear(id);
    if (year.status !== 'active') {
      throw new FinanceRepositoryError(
        'archived-year',
        'Archived academic years are read-only. Reopen the year for correction first.',
      );
    }
    return year;
  }

  async function readPlan(id: string): Promise<ActionPlan> {
    const raw: unknown = await db.actionPlans.get(id);
    if (raw === undefined) {
      throw new FinanceRepositoryError(
        'not-found',
        'That action plan no longer exists.',
      );
    }
    const parsed = actionPlanSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readActivity(id: string): Promise<Activity> {
    const raw: unknown = await db.activities.get(id);
    if (raw === undefined) {
      throw new FinanceRepositoryError(
        'not-found',
        'That activity no longer exists.',
      );
    }
    const parsed = activitySchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readExpenseCategory(id: string): Promise<ExpenseCategory> {
    const raw: unknown = await db.expenseCategories.get(id);
    if (raw === undefined) {
      throw new FinanceRepositoryError(
        'not-found',
        'That expense category no longer exists.',
      );
    }
    const parsed = expenseCategorySchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function readTransaction(id: string): Promise<FinancialTransaction> {
    const raw: unknown = await db.financialTransactions.get(id);
    if (raw === undefined) {
      throw new FinanceRepositoryError(
        'not-found',
        'That transaction no longer exists.',
      );
    }
    const parsed = financialTransactionSchema.safeParse(raw);
    if (!parsed.success) throw invalidStoredData();
    return parsed.data;
  }

  async function assertUniqueExpenseCategoryName(
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const normalized = normalizeExpenseCategoryName(name);
    const conflict = await db.expenseCategories
      .where('normalizedName')
      .equals(normalized)
      .first();
    if (conflict && conflict.id !== exceptId) {
      throw new FinanceRepositoryError(
        'duplicate-expense-category',
        `The expense category "${conflict.name}" already exists.`,
      );
    }
  }

  function assertDateInYear(date: string, year: AcademicYear): void {
    if (date < year.startDate || date > year.endDate) {
      throw new FinanceRepositoryError(
        'invalid-date',
        `Use a date between ${year.startDate} and ${year.endDate} for ${year.label}.`,
      );
    }
  }

  /**
   * Validate a standard or replacement transaction against its year, linked
   * activity and inherited funding category. Returns the resolved activity.
   */
  async function validateTransactionFields(
    fields: FinancialTransactionInput,
  ): Promise<{ year: AcademicYear; activity: Activity | null }> {
    const year = await readEditableYear(fields.academicYearId);
    assertDateInYear(fields.transactionDate, year);

    if (fields.direction === 'outgoing' && fields.expenseCategoryId === null) {
      throw new FinanceRepositoryError(
        'invalid-input',
        'Choose an expense category for an outgoing transaction.',
      );
    }
    if (fields.expenseCategoryId !== null) {
      const expenseCategory = await readExpenseCategory(fields.expenseCategoryId);
      if (!expenseCategory.active) {
        throw new FinanceRepositoryError(
          'expense-category-inactive',
          'That expense category is inactive. Choose an active category.',
        );
      }
    }

    if (fields.activityId === null) {
      if (fields.sessionId !== null) {
        throw new FinanceRepositoryError(
          'session-mismatch',
          'A session-linked transaction must also link its activity.',
        );
      }
      return { year, activity: null };
    }

    const activity = await readActivity(fields.activityId);
    const plan = await readPlan(activity.actionPlanId);
    if (plan.academicYearId !== year.id) {
      throw new FinanceRepositoryError(
        'invalid-input',
        'The linked activity belongs to a different academic year.',
      );
    }
    if (activity.status === 'archived') {
      throw new FinanceRepositoryError(
        'archived-activity',
        'Archived activities are read-only history and cannot receive new transactions.',
      );
    }

    if (fields.sessionId !== null) {
      const sessionRaw: unknown = await db.activitySessions.get(fields.sessionId);
      if (sessionRaw === undefined) {
        throw new FinanceRepositoryError(
          'not-found',
          'That session no longer exists.',
        );
      }
      const session = activitySessionSchema.safeParse(sessionRaw);
      if (!session.success) throw invalidStoredData();
      if (session.data.activityId !== activity.id) {
        throw new FinanceRepositoryError(
          'session-mismatch',
          'That session belongs to a different activity.',
        );
      }
    }

    if (activity.parentActivityId === null) {
      if (
        activity.fundingCategory !== null &&
        activity.fundingCategory !== fields.fundingCategory
      ) {
        throw new FinanceRepositoryError(
          'funding-mismatch',
          `This event uses the ${activity.fundingCategory} funding category. Post the transaction with that category instead.`,
        );
      }
      return { year, activity };
    }

    if (activity.fundingCategory !== null) {
      throw new FinanceRepositoryError(
        'funding-child',
        'A subactivity inherits its main event funding category and cannot carry its own.',
      );
    }
    const parent = await readActivity(activity.parentActivityId);
    if (parent.fundingCategory !== null && parent.fundingCategory !== fields.fundingCategory) {
      throw new FinanceRepositoryError(
        'funding-mismatch',
        `This subactivity inherits the ${parent.fundingCategory} funding category from its main event. Post the transaction with that category instead.`,
      );
    }
    return { year, activity };
  }

  async function assertFundingCategory(
    fields: { fundingCategory: string },
  ): Promise<FundingCategory> {
    if (!(FUNDING_CATEGORIES as readonly string[]).includes(fields.fundingCategory)) {
      throw new FinanceRepositoryError(
        'invalid-input',
        'Choose a known funding category.',
      );
    }
    return fields.fundingCategory as FundingCategory;
  }

  function buildStandardTransaction(
    fields: FinancialTransactionInput,
  ): FinancialTransaction {
    const timestamp = now();
    return {
      ...fields,
      id: newId(),
      kind: 'standard',
      reversesTransactionId: null,
      replacementForTransactionId: null,
      correctionReason: null,
      correctionDate: null,
      correctionReference: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  return {
    async listExpenseCategories(): Promise<ExpenseCategory[]> {
      const rows: unknown[] = await db.expenseCategories.toArray();
      return rows
        .map((row) => {
          const parsed = expenseCategorySchema.safeParse(row);
          if (!parsed.success) throw invalidStoredData();
          return parsed.data;
        })
        .sort((left, right) => {
          if (left.active !== right.active) return left.active ? -1 : 1;
          return left.name.localeCompare(right.name);
        });
    },

    async createExpenseCategory(
      input: ExpenseCategoryInput,
    ): Promise<ExpenseCategory> {
      const parsed = expenseCategoryInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new FinanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ?? 'Check the expense-category name.',
        );
      }
      await assertUniqueExpenseCategoryName(parsed.data.name, null);
      const timestamp = now();
      const category: ExpenseCategory = {
        id: newId(),
        name: parsed.data.name,
        normalizedName: normalizeExpenseCategoryName(parsed.data.name),
        active: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await db.transaction('rw', db.expenseCategories, async () => {
        await db.expenseCategories.add(category);
      });
      return category;
    },

    async renameExpenseCategory(
      id: string,
      input: ExpenseCategoryInput,
    ): Promise<ExpenseCategory> {
      const existing = await readExpenseCategory(id);
      const parsed = expenseCategoryInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new FinanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ?? 'Check the expense-category name.',
        );
      }
      await assertUniqueExpenseCategoryName(parsed.data.name, id);
      const updated: ExpenseCategory = {
        ...existing,
        name: parsed.data.name,
        normalizedName: normalizeExpenseCategoryName(parsed.data.name),
        updatedAt: now(),
      };
      await db.transaction('rw', db.expenseCategories, async () => {
        await db.expenseCategories.put(updated);
      });
      return updated;
    },

    async setExpenseCategoryActive(
      id: string,
      active: boolean,
    ): Promise<ExpenseCategory> {
      const existing = await readExpenseCategory(id);
      if (existing.active === active) return existing;
      const updated: ExpenseCategory = {
        ...existing,
        active,
        updatedAt: now(),
      };
      await db.transaction('rw', db.expenseCategories, async () => {
        await db.expenseCategories.put(updated);
      });
      return updated;
    },

    async listTransactions(
      academicYearId?: string,
    ): Promise<FinancialTransaction[]> {
      const rows: unknown[] = academicYearId
        ? await db.financialTransactions
            .where('academicYearId')
            .equals(academicYearId)
            .toArray()
        : await db.financialTransactions.toArray();
      return rows.map((row) => {
        const parsed = financialTransactionSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    async postTransaction(
      input: FinancialTransactionInput,
    ): Promise<FinancialTransaction> {
      const parsed = financialTransactionInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new FinanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ??
            'Check the transaction fields and try again.',
        );
      }
      await assertFundingCategory(parsed.data);
      await validateTransactionFields(parsed.data);
      if (parsed.data.direction === 'incoming' && parsed.data.sessionId !== null) {
        const existing = await db.financialTransactions
          .where('sessionId')
          .equals(parsed.data.sessionId)
          .filter(
            (row) =>
              row.kind === 'standard' && row.direction === 'incoming',
          )
          .count();
        if (existing > 0) {
          throw new FinanceRepositoryError(
            'duplicate-session-fund',
            'This session already has a fund-raised amount. Each session can record one fund-raised entry; add extra money to the activity ledger instead.',
          );
        }
      }
      const transaction = buildStandardTransaction(parsed.data);
      await db.transaction('rw', db.financialTransactions, async () => {
        await db.financialTransactions.add(transaction);
      });
      return transaction;
    },

    async postCorrection(
      input: TransactionCorrectionInput,
    ): Promise<TransactionCorrectionResult> {
      const parsed = transactionCorrectionInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new FinanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ??
            'Check the correction fields and try again.',
        );
      }
      const original = await readTransaction(parsed.data.originalTransactionId);
      if (original.kind !== 'standard') {
        throw new FinanceRepositoryError(
          'correction-not-allowed',
          'Correction entries cannot be corrected again. Correct the current standard transaction instead.',
        );
      }
      const alreadyCorrected = await db.financialTransactions
        .where('reversesTransactionId')
        .equals(original.id)
        .first();
      if (alreadyCorrected) {
        throw new FinanceRepositoryError(
          'already-corrected',
          'That transaction has already been corrected. Correct the replacement instead.',
        );
      }

      const year = await readEditableYear(original.academicYearId);
      assertDateInYear(parsed.data.correctionDate, year);

      const replacementFields: FinancialTransactionInput = {
        ...parsed.data.replacement,
        academicYearId: original.academicYearId,
      };
      await assertFundingCategory(replacementFields);
      await validateTransactionFields(replacementFields);

      const timestamp = now();
      const reversal: FinancialTransaction = {
        id: newId(),
        academicYearId: original.academicYearId,
        direction: oppositeDirection(original.direction),
        amountPaise: original.amountPaise,
        transactionDate: parsed.data.correctionDate,
        fundingCategory: original.fundingCategory,
        expenseCategoryId: null,
        activityId: original.activityId,
        sessionId: original.sessionId,
        description: original.description,
        referenceNumber: original.referenceNumber,
        counterparty: original.counterparty,
        paymentMode: original.paymentMode,
        notes: original.notes,
        kind: 'reversal',
        reversesTransactionId: original.id,
        replacementForTransactionId: null,
        correctionReason: parsed.data.reason,
        correctionDate: parsed.data.correctionDate,
        correctionReference: parsed.data.correctionReference,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const replacement: FinancialTransaction = {
        ...replacementFields,
        id: newId(),
        transactionDate: replacementFields.transactionDate,
        kind: 'standard',
        reversesTransactionId: null,
        replacementForTransactionId: original.id,
        correctionReason: parsed.data.reason,
        correctionDate: parsed.data.correctionDate,
        correctionReference: parsed.data.correctionReference,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      await db.transaction('rw', db.financialTransactions, async () => {
        await db.financialTransactions.add(reversal);
        await db.financialTransactions.add(replacement);
      });
      return { reversal, replacement };
    },

    async listFundraiserDetails(): Promise<FundraiserDetail[]> {
      const rows: unknown[] = await db.fundraiserDetails.toArray();
      return rows.map((row) => {
        const parsed = fundraiserDetailSchema.safeParse(row);
        if (!parsed.success) throw invalidStoredData();
        return parsed.data;
      });
    },

    async getFundraiserDetail(
      mainActivityId: string,
    ): Promise<FundraiserDetail | null> {
      const raw: unknown = await db.fundraiserDetails
        .where('mainActivityId')
        .equals(mainActivityId)
        .first();
      if (raw === undefined) return null;
      const parsed = fundraiserDetailSchema.safeParse(raw);
      if (!parsed.success) throw invalidStoredData();
      return parsed.data;
    },

    async saveFundraiserDetail(
      input: FundraiserDetailInput,
    ): Promise<FundraiserDetail> {
      const parsed = fundraiserDetailInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new FinanceRepositoryError(
          'invalid-input',
          parsed.error.issues[0]?.message ??
            'Check the fundraiser details and try again.',
        );
      }
      const mainActivity = await readActivity(parsed.data.mainActivityId);
      if (mainActivity.parentActivityId !== null) {
        throw new FinanceRepositoryError(
          'invalid-input',
          'Fundraiser details belong to a main event, not a subactivity.',
        );
      }
      const plan = await readPlan(mainActivity.actionPlanId);
      await readEditableYear(plan.academicYearId);

      const existingRaw: unknown = await db.fundraiserDetails
        .where('mainActivityId')
        .equals(mainActivity.id)
        .first();
      let existing: FundraiserDetail | null = null;
      if (existingRaw !== undefined) {
        const parsedExisting = fundraiserDetailSchema.safeParse(existingRaw);
        if (!parsedExisting.success) throw invalidStoredData();
        existing = parsedExisting.data;
      }

      const timestamp = now();
      const detail: FundraiserDetail = {
        ...parsed.data,
        id: existing?.id ?? newId(),
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };
      await db.transaction('rw', db.fundraiserDetails, async () => {
        await db.fundraiserDetails.put(detail);
      });
      return detail;
    },
  };
}
