/**
 * Finance domain types and pure calculations.
 *
 * The ledger records incoming and outgoing transactions only. It never stores or
 * presents an opening balance, running bank balance or authoritative account
 * balance. Money is integer paise and amounts are always positive; direction
 * carries the sign. Posted rows are immutable history and are corrected with a
 * reversal plus a replacement row, never by editing or deleting the original.
 *
 * This module is pure: no DOM, Lit, Dexie or browser imports.
 */
import type { Activity, ActivitySession } from './activity';
import type { ActivityType } from './action-plan';
import type { ActivityAttendance } from './attendance';

export const FUNDING_CATEGORIES = [
  'general',
  'camp',
  'sponsored',
  'fundraised',
] as const;
export type FundingCategory = (typeof FUNDING_CATEGORIES)[number];

export const FUNDING_CATEGORY_LABELS: Record<FundingCategory, string> = {
  general: 'General',
  camp: 'Camp',
  sponsored: 'Sponsored',
  fundraised: 'Fundraised',
};

export const TRANSACTION_DIRECTIONS = ['incoming', 'outgoing'] as const;
export type TransactionDirection = (typeof TRANSACTION_DIRECTIONS)[number];

export const TRANSACTION_DIRECTION_LABELS: Record<
  TransactionDirection,
  string
> = {
  incoming: 'Incoming',
  outgoing: 'Outgoing',
};

export const TRANSACTION_KINDS = [
  'standard',
  'reversal',
  'adjustment',
] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

export interface ExpenseCategory {
  id: string;
  name: string;
  /** Trimmed, case-folded form used for the unique index and comparisons. */
  normalizedName: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategoryInput {
  name: string;
}

export interface ExpenseCategorySeed {
  id: string;
  name: string;
}

/** Expense-category names are unique after trimming and case folding. */
export function normalizeExpenseCategoryName(value: string): string {
  return value.trim().toLowerCase();
}

/** Seed rows are editable; their stable ids preserve historical references. */
export const SEEDED_EXPENSE_CATEGORIES: readonly ExpenseCategorySeed[] = [
  { id: 'expense-refreshment', name: 'Refreshment' },
  { id: 'expense-transportation', name: 'Transportation' },
  { id: 'expense-preparation', name: 'Preparation' },
];

export interface FinancialTransaction {
  id: string;
  academicYearId: string;
  direction: TransactionDirection;
  /** Always positive whole paise; direction determines the ledger sign. */
  amountPaise: number;
  /** Date-only value. */
  transactionDate: string;
  fundingCategory: FundingCategory;
  /** Required for standard outgoing rows; null for incoming and reversal rows. */
  expenseCategoryId: string | null;
  /** Optional link to a main activity or subactivity. */
  activityId: string | null;
  /**
   * Optional link to the activity session this money belongs to. A session can
   * carry at most one incoming fund-raised row but any number of expenses.
   */
  sessionId: string | null;
  description: string;
  referenceNumber: string;
  counterparty: string;
  paymentMode: string;
  notes: string;
  kind: TransactionKind;
  /** Set on reversal/adjustment rows; points at the immutable original. */
  reversesTransactionId: string | null;
  /** Set on the replacement row produced by the correction flow. */
  replacementForTransactionId: string | null;
  /** Required on correction entries; the reason the original was corrected. */
  correctionReason: string | null;
  /** Date-only correction date; required on correction entries. */
  correctionDate: string | null;
  /** Correction reference; required on correction entries. */
  correctionReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialTransactionInput {
  academicYearId: string;
  direction: TransactionDirection;
  amountPaise: number;
  transactionDate: string;
  fundingCategory: FundingCategory;
  expenseCategoryId: string | null;
  activityId: string | null;
  sessionId: string | null;
  description: string;
  referenceNumber: string;
  counterparty: string;
  paymentMode: string;
  notes: string;
}

/** The corrected values for a replacement row; the year comes from the original. */
export type TransactionReplacementInput = Omit<
  FinancialTransactionInput,
  'academicYearId'
>;

export interface TransactionCorrectionInput {
  originalTransactionId: string;
  reason: string;
  correctionDate: string;
  correctionReference: string;
  replacement: TransactionReplacementInput;
}

export interface FundraiserDetail {
  id: string;
  mainActivityId: string;
  couponsIssued: number | null;
  couponsSold: number | null;
  couponsReturnedUnsold: number | null;
  ticketPricePaise: number | null;
  collectionAmountPaise: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface FundraiserDetailInput {
  mainActivityId: string;
  couponsIssued: number | null;
  couponsSold: number | null;
  couponsReturnedUnsold: number | null;
  ticketPricePaise: number | null;
  collectionAmountPaise: number | null;
  notes: string;
}

export interface FinancialStatementFilters {
  fromDate: string | null;
  toDate: string | null;
  fundingCategory: FundingCategory | null;
  /** A main activity id; its subactivities are included. */
  activityId: string | null;
}

export function emptyFinancialFilters(): FinancialStatementFilters {
  return {
    fromDate: null,
    toDate: null,
    fundingCategory: null,
    activityId: null,
  };
}

export type CorrectionState =
  | 'posted'
  | 'corrected'
  | 'reversal'
  | 'replacement'
  | 'adjustment';

export interface FinancialStatementRow {
  transaction: FinancialTransaction;
  state: CorrectionState;
}

export interface FinancialStatementTotals {
  incomingPaise: number;
  outgoingPaise: number;
  /** Incoming minus outgoing, explicitly a derived flow, never a balance. */
  netFlowPaise: number;
  entryCount: number;
}

export interface FundingCategoryTotal {
  category: FundingCategory;
  incomingPaise: number;
  outgoingPaise: number;
  entryCount: number;
}

export interface FinancialStatement {
  rows: FinancialStatementRow[];
  totals: FinancialStatementTotals;
  byCategory: FundingCategoryTotal[];
}

/**
 * The funding category a recorded activity resolves to.
 *
 * A main activity owns the category; a subactivity inherits its parent's. A
 * child row that carries its own category is invalid stored data.
 */
export function resolveActivityFundingCategory(
  activity: Activity,
  activitiesById: ReadonlyMap<string, Activity>,
): FundingCategory | null {
  if (activity.parentActivityId === null) {
    return activity.fundingCategory ?? null;
  }
  const parent = activitiesById.get(activity.parentActivityId);
  return parent?.fundingCategory ?? null;
}

/** True when a child row disagrees with an assigned parent category. */
export function hasFundingConflict(
  activity: Activity,
  activitiesById: ReadonlyMap<string, Activity>,
): boolean {
  if (activity.parentActivityId === null || activity.fundingCategory === null) {
    return false;
  }
  const parent = activitiesById.get(activity.parentActivityId);
  return (
    parent !== undefined &&
    parent.fundingCategory !== null &&
    parent.fundingCategory !== activity.fundingCategory
  );
}

function inDateRange(
  date: string,
  filters: FinancialStatementFilters,
): boolean {
  if (filters.fromDate && date < filters.fromDate) return false;
  if (filters.toDate && date > filters.toDate) return false;
  return true;
}

function matchesActivityFilter(
  transaction: FinancialTransaction,
  filters: FinancialStatementFilters,
  activitiesById: ReadonlyMap<string, Activity>,
): boolean {
  if (!filters.activityId) return true;
  if (!transaction.activityId) return false;
  if (transaction.activityId === filters.activityId) return true;
  const activity = activitiesById.get(transaction.activityId);
  return activity?.parentActivityId === filters.activityId;
}

function correctionStates(
  transactions: readonly FinancialTransaction[],
): Map<string, CorrectionState> {
  const reversed = new Set<string>();
  for (const transaction of transactions) {
    if (transaction.reversesTransactionId) {
      reversed.add(transaction.reversesTransactionId);
    }
  }
  const states = new Map<string, CorrectionState>();
  for (const transaction of transactions) {
    if (transaction.kind === 'reversal') {
      states.set(transaction.id, 'reversal');
    } else if (transaction.kind === 'adjustment') {
      states.set(transaction.id, 'adjustment');
    } else if (reversed.has(transaction.id)) {
      states.set(transaction.id, 'corrected');
    } else if (transaction.replacementForTransactionId) {
      states.set(transaction.id, 'replacement');
    } else {
      states.set(transaction.id, 'posted');
    }
  }
  return states;
}

/**
 * Build the financial statement from immutable ledger rows.
 *
 * All rows, including reversals, are included so corrections net correctly and
 * remain audit-visible. No opening balance is added and the difference is named
 * net recorded flow, never a bank balance.
 */
export function buildFinancialStatement(input: {
  transactions: readonly FinancialTransaction[];
  activities: readonly Activity[];
  filters: FinancialStatementFilters;
}): FinancialStatement {
  const activitiesById = new Map(
    input.activities.map((activity) => [activity.id, activity]),
  );
  const states = correctionStates(input.transactions);

  const rows = input.transactions
    .filter((transaction) => inDateRange(transaction.transactionDate, input.filters))
    .filter(
      (transaction) =>
        !input.filters.fundingCategory ||
        transaction.fundingCategory === input.filters.fundingCategory,
    )
    .filter((transaction) =>
      matchesActivityFilter(transaction, input.filters, activitiesById),
    )
    .map((transaction) => ({
      transaction,
      state: states.get(transaction.id) ?? 'posted',
    }))
    .sort((left, right) => {
      if (left.transaction.transactionDate !== right.transaction.transactionDate) {
        return right.transaction.transactionDate.localeCompare(
          left.transaction.transactionDate,
        );
      }
      return right.transaction.createdAt.localeCompare(left.transaction.createdAt);
    });

  const totals: FinancialStatementTotals = {
    incomingPaise: 0,
    outgoingPaise: 0,
    netFlowPaise: 0,
    entryCount: rows.length,
  };
  const byCategory = FUNDING_CATEGORIES.map((category) => ({
    category,
    incomingPaise: 0,
    outgoingPaise: 0,
    entryCount: 0,
  }));

  for (const { transaction } of rows) {
    if (transaction.direction === 'incoming') {
      totals.incomingPaise += transaction.amountPaise;
    } else {
      totals.outgoingPaise += transaction.amountPaise;
    }
    const categoryTotal = byCategory.find(
      (entry) => entry.category === transaction.fundingCategory,
    );
    if (categoryTotal) {
      categoryTotal.entryCount += 1;
      if (transaction.direction === 'incoming') {
        categoryTotal.incomingPaise += transaction.amountPaise;
      } else {
        categoryTotal.outgoingPaise += transaction.amountPaise;
      }
    }
  }
  totals.netFlowPaise = totals.incomingPaise - totals.outgoingPaise;

  return { rows, totals, byCategory };
}

export interface AppliedFinanceFilter {
  key: 'year' | 'from' | 'to' | 'fundingCategory' | 'activity';
  label: string;
  value: string;
}

/** Applied filters are explicit so a printed statement is never ambiguous. */
export function describeFinancialFilters(input: {
  yearLabel: string;
  filters: FinancialStatementFilters;
  activityName: string | null;
}): AppliedFinanceFilter[] {
  const result: AppliedFinanceFilter[] = [
    { key: 'year', label: 'Academic year', value: input.yearLabel },
  ];
  if (input.filters.fromDate) {
    result.push({ key: 'from', label: 'From date', value: input.filters.fromDate });
  }
  if (input.filters.toDate) {
    result.push({ key: 'to', label: 'To date', value: input.filters.toDate });
  }
  if (input.filters.fundingCategory) {
    result.push({
      key: 'fundingCategory',
      label: 'Funding category',
      value: FUNDING_CATEGORY_LABELS[input.filters.fundingCategory],
    });
  }
  if (input.filters.activityId && input.activityName) {
    result.push({
      key: 'activity',
      label: 'Main event',
      value: input.activityName,
    });
  }
  return result;
}

/** Quantity validation is attempted only when every relevant figure exists. */
export function fundraiserQuantityIssue(
  detail: Pick<
    FundraiserDetail,
    'couponsIssued' | 'couponsSold' | 'couponsReturnedUnsold'
  >,
): string | null {
  const { couponsIssued, couponsSold, couponsReturnedUnsold } = detail;
  if (
    couponsIssued === null ||
    couponsSold === null ||
    couponsReturnedUnsold === null
  ) {
    return null;
  }
  if (couponsSold + couponsReturnedUnsold > couponsIssued) {
    return 'Sold plus returned-unsold coupons cannot be greater than the number issued.';
  }
  return null;
}

/** Expected ticket value is illustrative only; it is never posted to the ledger. */
export function fundraiserExpectedPaise(
  detail: Pick<FundraiserDetail, 'couponsSold' | 'ticketPricePaise'>,
): number | null {
  if (detail.couponsSold === null || detail.ticketPricePaise === null) {
    return null;
  }
  const expected = detail.couponsSold * detail.ticketPricePaise;
  return Number.isSafeInteger(expected) ? expected : null;
}

export interface FundraiserReport {
  mainActivity: Activity;
  subActivities: Activity[];
  sessions: ActivitySession[];
  dates: string[];
  activityTypes: ActivityType[];
  mainMinutes: number;
  subMinutes: number;
  totalMinutes: number;
  presentCount: number;
  absentCount: number;
  attendanceRecords: number;
  incomingPaise: number;
  outgoingPaise: number;
  netFlowPaise: number;
  transactions: FinancialTransaction[];
  detail: FundraiserDetail | null;
  expectedPaise: number | null;
  quantityIssue: string | null;
}

/**
 * Dedicated fundraiser report data.
 *
 * Activity sessions, attendance and money all come from the same persisted
 * records as the registers. Income is only the ledger rows linked to this event
 * or its subactivities, so a coupon quantity or a free-text collection note can
 * never be counted as a second income source.
 */
export function buildFundraiserReport(input: {
  mainActivity: Activity;
  activities: readonly Activity[];
  sessions: readonly ActivitySession[];
  attendance: readonly ActivityAttendance[];
  transactions: readonly FinancialTransaction[];
  detail: FundraiserDetail | null;
}): FundraiserReport {
  const subActivities = input.activities
    .filter((activity) => activity.parentActivityId === input.mainActivity.id)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const activityIds = new Set([
    input.mainActivity.id,
    ...subActivities.map((activity) => activity.id),
  ]);

  const sessions = input.sessions
    .filter((session) => activityIds.has(session.activityId))
    .sort((left, right) => left.date.localeCompare(right.date));

  let mainMinutes = 0;
  let subMinutes = 0;
  for (const session of sessions) {
    if (session.activityId === input.mainActivity.id) {
      mainMinutes += session.minutes;
    } else {
      subMinutes += session.minutes;
    }
  }

  const sessionIds = new Set(sessions.map((session) => session.id));
  const attendance = input.attendance.filter(
    (row) => sessionIds.has(row.sessionId),
  );
  let presentCount = 0;
  let absentCount = 0;
  for (const row of attendance) {
    if (row.status === 'present') presentCount += 1;
    else absentCount += 1;
  }

  const transactions = input.transactions
    .filter(
      (transaction) =>
        transaction.activityId !== null &&
        activityIds.has(transaction.activityId),
    )
    .sort((left, right) =>
      right.transactionDate.localeCompare(left.transactionDate),
    );

  let incomingPaise = 0;
  let outgoingPaise = 0;
  for (const transaction of transactions) {
    if (transaction.direction === 'incoming') incomingPaise += transaction.amountPaise;
    else outgoingPaise += transaction.amountPaise;
  }

  const detail = input.detail;
  return {
    mainActivity: input.mainActivity,
    subActivities,
    sessions,
    dates: Array.from(new Set(sessions.map((session) => session.date))),
    activityTypes: Array.from(
      new Set(
        [input.mainActivity, ...subActivities].map(
          (activity) => activity.activityType,
        ),
      ),
    ),
    mainMinutes,
    subMinutes,
    totalMinutes: mainMinutes + subMinutes,
    presentCount,
    absentCount,
    attendanceRecords: attendance.length,
    incomingPaise,
    outgoingPaise,
    netFlowPaise: incomingPaise - outgoingPaise,
    transactions,
    detail,
    expectedPaise: detail ? fundraiserExpectedPaise(detail) : null,
    quantityIssue: detail ? fundraiserQuantityIssue(detail) : null,
  };
}
