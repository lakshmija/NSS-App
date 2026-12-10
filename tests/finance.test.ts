import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type NssDatabase } from '../src/data/db';
import { createActionPlanRepository } from '../src/data/action-plan-repository';
import { createActivityRepository } from '../src/data/activity-repository';
import {
  FinanceRepositoryError,
  createFinanceRepository,
} from '../src/data/finance-repository';
import type { Activity } from '../src/domain/activity';
import {
  FUNDING_CATEGORIES,
  SEEDED_EXPENSE_CATEGORIES,
  buildFinancialStatement,
  buildFundraiserReport,
  emptyFinancialFilters,
  fundraiserExpectedPaise,
  fundraiserQuantityIssue,
  type FinancialTransaction,
  type FinancialTransactionInput,
  type FundraiserDetail,
} from '../src/domain/finance';
import {
  formatPaiseAsRupeeInput,
  formatPaiseAsRupees,
  parseRupeesToPaise,
} from '../src/shared/money';

const databaseNames: string[] = [];
const openDatabases: NssDatabase[] = [];

function makeDatabase(): NssDatabase {
  const name = `nss-finance-${crypto.randomUUID()}`;
  databaseNames.push(name);
  const db = createDatabase(name);
  openDatabases.push(db);
  return db;
}

afterEach(async () => {
  for (const db of openDatabases.splice(0)) db.close();
  for (const name of databaseNames.splice(0)) await Dexie.delete(name);
});

async function fixture() {
  const db = makeDatabase();
  const plans = createActionPlanRepository(db);
  const activities = createActivityRepository(db);
  const repository = createFinanceRepository(db);

  const { year } = await plans.createAcademicYear({
    label: '2026-27',
    startDate: '2026-06-01',
    endDate: '2027-05-31',
    copyFromYearId: null,
  });
  const [plan] = await plans.listActionPlans();
  if (!plan) throw new Error('fixture plan missing');

  const main = await activities.createActivity({
    actionPlanId: plan.id,
    parentActivityId: null,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Health Camp',
    description: '',
    targetMinutes: null,
  });
  const child = await activities.createActivity({
    actionPlanId: plan.id,
    parentActivityId: main.id,
    definitionId: null,
    source: 'custom',
    prescribedKey: null,
    activityType: 'community_service',
    name: 'Health Camp Team',
    description: '',
    targetMinutes: null,
  });

  const categories = await repository.listExpenseCategories();
  const refreshment = categories.find(
    (category) => category.name === 'Refreshment',
  );
  if (!refreshment) throw new Error('seed category missing');

  return {
    db,
    plans,
    activities,
    repository,
    year,
    main,
    child,
    refreshment,
  };
}

function transactionInput(
  academicYearId: string,
  overrides: Partial<FinancialTransactionInput> = {},
): FinancialTransactionInput {
  return {
    academicYearId,
    direction: 'incoming',
    amountPaise: 500_000,
    transactionDate: '2026-09-10',
    fundingCategory: 'general',
    expenseCategoryId: null,
    activityId: null,
    sessionId: null,
    description: '',
    referenceNumber: '',
    counterparty: '',
    paymentMode: '',
    notes: '',
    ...overrides,
  };
}

describe('money helpers', () => {
  it('parses rupee input into integer paise once at the edge', () => {
    expect(parseRupeesToPaise('5000')).toBe(500_000);
    expect(parseRupeesToPaise('5000.5')).toBe(500_050);
    expect(parseRupeesToPaise('0.01')).toBe(1);
    expect(parseRupeesToPaise('')).toBeNull();
    expect(parseRupeesToPaise('0')).toBeNull();
    expect(parseRupeesToPaise('-10')).toBeNull();
    expect(parseRupeesToPaise('12.345')).toBeNull();
    expect(parseRupeesToPaise('12,000')).toBeNull();
    expect(parseRupeesToPaise('0', { allowZero: true })).toBe(0);
  });

  it('formats paise with Indian digit grouping and no floating point', () => {
    expect(formatPaiseAsRupees(0)).toBe('₹0.00');
    expect(formatPaiseAsRupees(500_000)).toBe('₹5,000.00');
    expect(formatPaiseAsRupees(12_34_56_789)).toBe('₹12,34,567.89');
    expect(formatPaiseAsRupees(-250)).toBe('-₹2.50');
    expect(formatPaiseAsRupeeInput(500_050)).toBe('5000.5');
    expect(formatPaiseAsRupeeInput(null)).toBe('');
  });
});

describe('finance repository', () => {
  it('seeds editable expense categories and rejects duplicate names case-insensitively', async () => {
    const { repository } = await fixture();
    const categories = await repository.listExpenseCategories();
    expect(categories.map((category) => category.name).sort()).toEqual(
      SEEDED_EXPENSE_CATEGORIES.map((category) => category.name).sort(),
    );

    const existing = categories[0]!;
    await expect(
      repository.createExpenseCategory({ name: existing.name.toUpperCase() }),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'duplicate-expense-category',
    });

    const renamed = await repository.renameExpenseCategory(existing.id, {
      name: 'Refreshments and snacks',
    });
    expect(renamed.id).toBe(existing.id);
    expect(renamed.name).toBe('Refreshments and snacks');
  });

  it('posts incoming and outgoing rows as positive integer paise and requires an expense category for outgoing', async () => {
    const { repository, year, refreshment } = await fixture();

    const incoming = await repository.postTransaction(
      transactionInput(year.id, { fundingCategory: 'sponsored' }),
    );
    expect(incoming.amountPaise).toBe(500_000);

    await expect(
      repository.postTransaction(
        transactionInput(year.id, { direction: 'outgoing' }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'invalid-input',
    });

    const outgoing = await repository.postTransaction(
      transactionInput(year.id, {
        direction: 'outgoing',
        amountPaise: 123_45,
        expenseCategoryId: refreshment.id,
      }),
    );
    expect(outgoing.expenseCategoryId).toBe(refreshment.id);

    await expect(
      repository.postTransaction(
        transactionInput(year.id, { amountPaise: 0 }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'invalid-input',
    });
  });

  it('rejects transactions in archived years and outside the year dates', async () => {
    const { plans, repository, year } = await fixture();
    const { year: nextYear } = await plans.createAcademicYear({
      label: '2027-28',
      startDate: '2027-06-01',
      endDate: '2028-05-31',
      copyFromYearId: null,
    });

    await expect(
      repository.postTransaction(transactionInput(year.id)),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'archived-year',
    });

    await expect(
      repository.postTransaction(
        transactionInput(nextYear.id, { transactionDate: '2026-09-10' }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'invalid-date',
    });
  });

  it('inherits the main-event funding category into subactivities and rejects disagreement', async () => {
    const { activities, repository, year, main, child } = await fixture();
    await activities.setFundingCategory(main.id, 'camp');

    const inherited = await repository.postTransaction(
      transactionInput(year.id, {
        fundingCategory: 'camp',
        activityId: child.id,
      }),
    );
    expect(inherited.fundingCategory).toBe('camp');

    await expect(
      repository.postTransaction(
        transactionInput(year.id, {
          fundingCategory: 'general',
          activityId: child.id,
        }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'funding-mismatch',
    });

    await expect(
      repository.postTransaction(
        transactionInput(year.id, {
          fundingCategory: 'general',
          activityId: main.id,
        }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'funding-mismatch',
    });

    await expect(
      activities.setFundingCategory(child.id, 'camp'),
    ).rejects.toMatchObject({ code: 'funding-child' });
  });

  it('refuses to change an event category while posted transactions use another', async () => {
    const { activities, repository, year, main } = await fixture();
    await repository.postTransaction(
      transactionInput(year.id, {
        fundingCategory: 'general',
        activityId: main.id,
      }),
    );

    await expect(
      activities.setFundingCategory(main.id, 'camp'),
    ).rejects.toMatchObject({ code: 'funding-conflict' });
  });

  it('keeps posted rows immutable and posts a reversal plus replacement with an audit trail', async () => {
    const { repository, year, refreshment } = await fixture();
    const original = await repository.postTransaction(
      transactionInput(year.id, {
        direction: 'outgoing',
        amountPaise: 50_000,
        expenseCategoryId: refreshment.id,
        description: 'Original entry',
      }),
    );

    const { reversal, replacement } = await repository.postCorrection({
      originalTransactionId: original.id,
      reason: 'Wrong amount entered',
      correctionDate: '2026-10-01',
      correctionReference: 'CORR-1',
      replacement: {
        direction: 'outgoing',
        amountPaise: 45_000,
        transactionDate: '2026-09-10',
        fundingCategory: 'general',
        expenseCategoryId: refreshment.id,
        activityId: null,
        sessionId: null,
        description: 'Corrected entry',
        referenceNumber: '',
        counterparty: '',
        paymentMode: '',
        notes: '',
      },
    });

    expect(reversal.kind).toBe('reversal');
    expect(reversal.direction).toBe('incoming');
    expect(reversal.reversesTransactionId).toBe(original.id);
    expect(reversal.correctionReason).toBe('Wrong amount entered');
    expect(replacement.kind).toBe('standard');
    expect(replacement.replacementForTransactionId).toBe(original.id);
    expect(replacement.amountPaise).toBe(45_000);

    const all = await repository.listTransactions(year.id);
    expect(all).toHaveLength(3);
    expect(all.find((row) => row.id === original.id)).toEqual(original);
    expect(all.filter((row) => row.kind === 'reversal')).toHaveLength(1);

    await expect(
      repository.postCorrection({
        originalTransactionId: original.id,
        reason: 'Again',
        correctionDate: '2026-10-02',
        correctionReference: 'CORR-2',
        replacement: {
          direction: 'outgoing',
          amountPaise: 40_000,
          transactionDate: '2026-09-10',
          fundingCategory: 'general',
          expenseCategoryId: refreshment.id,
          activityId: null,
          sessionId: null,
          description: '',
          referenceNumber: '',
          counterparty: '',
          paymentMode: '',
          notes: '',
        },
      }),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'already-corrected',
    });

    // A replacement is the current value and can itself be corrected later.
    const chained = await repository.postCorrection({
      originalTransactionId: replacement.id,
      reason: 'Final amount confirmed',
      correctionDate: '2026-10-03',
      correctionReference: 'CORR-3',
      replacement: {
        direction: 'outgoing',
        amountPaise: 42_000,
        transactionDate: '2026-09-10',
        fundingCategory: 'general',
        expenseCategoryId: refreshment.id,
        activityId: null,
        sessionId: null,
        description: 'Final entry',
        referenceNumber: '',
        counterparty: '',
        paymentMode: '',
        notes: '',
      },
    });
    expect(chained.reversal.reversesTransactionId).toBe(replacement.id);
    const statement = buildFinancialStatement({
      transactions: await repository.listTransactions(year.id),
      activities: [],
      filters: emptyFinancialFilters(),
    });
    expect(statement.totals).toMatchObject({
      incomingPaise: 50_000 + 45_000,
      outgoingPaise: 50_000 + 45_000 + 42_000,
      netFlowPaise: 50_000 + 45_000 - (50_000 + 45_000 + 42_000),
    });
  });

  it('blocks deleting an activity that has posted financial history', async () => {
    const { activities, repository, year, main } = await fixture();
    await repository.postTransaction(
      transactionInput(year.id, {
        fundingCategory: 'general',
        activityId: main.id,
      }),
    );

    await expect(activities.deleteActivity(main.id)).rejects.toMatchObject({
      code: 'financial-link',
    });
    await expect(activities.archiveActivity(main.id)).resolves.toMatchObject({
      status: 'archived',
    });
  });

  it('reverses an incoming row with an outgoing correction that needs no expense category', async () => {
    const { repository, year } = await fixture();
    const original = await repository.postTransaction(
      transactionInput(year.id, { fundingCategory: 'sponsored', amountPaise: 75_000 }),
    );

    const { reversal, replacement } = await repository.postCorrection({
      originalTransactionId: original.id,
      reason: 'Recorded against the wrong fund',
      correctionDate: '2026-10-05',
      correctionReference: 'CORR-IN-1',
      replacement: {
        direction: 'incoming',
        amountPaise: 60_000,
        transactionDate: '2026-09-10',
        fundingCategory: 'general',
        expenseCategoryId: null,
        activityId: null,
        sessionId: null,
        description: 'Corrected sponsorship',
        referenceNumber: '',
        counterparty: '',
        paymentMode: '',
        notes: '',
      },
    });

    expect(reversal.direction).toBe('outgoing');
    expect(reversal.expenseCategoryId).toBeNull();
    expect(reversal.fundingCategory).toBe('sponsored');
    expect(replacement.direction).toBe('incoming');

    // Reading the stored reversal must not fail the stricter standard-row rule.
    const all = await repository.listTransactions(year.id);
    expect(all).toHaveLength(3);
    const statement = buildFinancialStatement({
      transactions: all,
      activities: [],
      filters: emptyFinancialFilters(),
    });
    expect(statement.totals).toMatchObject({
      incomingPaise: 75_000 + 60_000,
      outgoingPaise: 75_000,
      netFlowPaise: 60_000,
    });
  });

  it('saves optional fundraiser details per main event and validates arithmetic only when present', async () => {
    const { repository, main, child } = await fixture();

    const detail = await repository.saveFundraiserDetail({
      mainActivityId: main.id,
      couponsIssued: null,
      couponsSold: null,
      couponsReturnedUnsold: null,
      ticketPricePaise: null,
      collectionAmountPaise: null,
      notes: '',
    });
    expect(detail.couponsIssued).toBeNull();

    await expect(
      repository.saveFundraiserDetail({
        mainActivityId: child.id,
        couponsIssued: 10,
        couponsSold: 10,
        couponsReturnedUnsold: 0,
        ticketPricePaise: 1000,
        collectionAmountPaise: 10_000,
        notes: '',
      }),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'invalid-input',
    });

    await expect(
      repository.saveFundraiserDetail({
        mainActivityId: main.id,
        couponsIssued: 10,
        couponsSold: 8,
        couponsReturnedUnsold: 5,
        ticketPricePaise: null,
        collectionAmountPaise: null,
        notes: '',
      }),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'invalid-input',
    });

    const saved = await repository.saveFundraiserDetail({
      mainActivityId: main.id,
      couponsIssued: 10,
      couponsSold: 8,
      couponsReturnedUnsold: 2,
      ticketPricePaise: 2_500,
      collectionAmountPaise: 20_000,
      notes: 'Coupons sold at the camp',
    });
    expect(saved.id).toBe(detail.id);
    await expect(repository.getFundraiserDetail(main.id)).resolves.toEqual(
      saved,
    );
  });
});

describe('session-linked finance', () => {
  it('allows one fund-raised entry and many expenses per session, and rejects a second fund', async () => {
    const { activities, repository, year, main, refreshment } = await fixture();
    const session = await activities.createSession({
      activityId: main.id,
      date: '2026-09-12',
      minutes: 120,
      description: 'Cleared the canal bank',
    });
    expect(session.description).toBe('Cleared the canal bank');

    const fund = await repository.postTransaction(
      transactionInput(year.id, {
        direction: 'incoming',
        activityId: main.id,
        sessionId: session.id,
      }),
    );
    expect(fund.sessionId).toBe(session.id);

    await expect(
      repository.postTransaction(
        transactionInput(year.id, {
          direction: 'incoming',
          activityId: main.id,
          sessionId: session.id,
        }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'duplicate-session-fund',
    });

    const expense = await repository.postTransaction(
      transactionInput(year.id, {
        direction: 'outgoing',
        expenseCategoryId: refreshment.id,
        activityId: main.id,
        sessionId: session.id,
      }),
    );
    expect(expense.sessionId).toBe(session.id);
  });

  it('rejects a session from a different activity and session-only links', async () => {
    const { activities, repository, year, main, child } = await fixture();
    const session = await activities.createSession({
      activityId: main.id,
      date: '2026-09-12',
      minutes: 60,
    });
    await expect(
      repository.postTransaction(
        transactionInput(year.id, { activityId: child.id, sessionId: session.id }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'session-mismatch',
    });
    // A session link without an activity is refused by the input schema.
    await expect(
      repository.postTransaction(
        transactionInput(year.id, { activityId: null, sessionId: session.id }),
      ),
    ).rejects.toMatchObject<Partial<FinanceRepositoryError>>({
      code: 'invalid-input',
    });
  });

  it('refuses to delete a session that has recorded money', async () => {
    const { activities, repository, year, main } = await fixture();
    const session = await activities.createSession({
      activityId: main.id,
      date: '2026-09-12',
      minutes: 60,
    });
    await repository.postTransaction(
      transactionInput(year.id, { activityId: main.id, sessionId: session.id }),
    );
    await expect(activities.deleteSession(session.id)).rejects.toMatchObject({
      code: 'financial-link',
    });
    // The session is still there and still listed.
    expect(
      (await activities.listSessions(main.id)).map((item) => item.id),
    ).toContain(session.id);
  });
});

describe('financial statement projection', () => {
  function transaction(
    overrides: Partial<FinancialTransaction>,
  ): FinancialTransaction {
    return {
      id: crypto.randomUUID(),
      academicYearId: 'year-1',
      direction: 'incoming',
      amountPaise: 100_000,
      transactionDate: '2026-09-10',
      fundingCategory: 'general',
      expenseCategoryId: null,
      activityId: null,
      sessionId: null,
      description: '',
      referenceNumber: '',
      counterparty: '',
      paymentMode: '',
      notes: '',
      kind: 'standard',
      reversesTransactionId: null,
      replacementForTransactionId: null,
      correctionReason: null,
      correctionDate: null,
      correctionReference: null,
      createdAt: '2026-09-10T10:00:00.000Z',
      updatedAt: '2026-09-10T10:00:00.000Z',
      ...overrides,
    };
  }

  it('reports incoming, outgoing and per-category totals including correction rows', () => {
    const original = transaction({
      id: 'original',
      direction: 'outgoing',
      amountPaise: 50_000,
      fundingCategory: 'camp',
    });
    const reversal = transaction({
      id: 'reversal',
      direction: 'incoming',
      amountPaise: 50_000,
      fundingCategory: 'camp',
      kind: 'reversal',
      reversesTransactionId: 'original',
      correctionReason: 'Duplicate',
      correctionDate: '2026-09-11',
      correctionReference: 'C1',
    });
    const replacement = transaction({
      id: 'replacement',
      direction: 'outgoing',
      amountPaise: 40_000,
      fundingCategory: 'camp',
      replacementForTransactionId: 'original',
      correctionReason: 'Duplicate',
      correctionDate: '2026-09-11',
      correctionReference: 'C1',
    });
    const funded = transaction({
      id: 'funded',
      direction: 'incoming',
      amountPaise: 200_000,
      fundingCategory: 'fundraised',
    });

    const statement = buildFinancialStatement({
      transactions: [original, reversal, replacement, funded],
      activities: [],
      filters: emptyFinancialFilters(),
    });

    expect(statement.totals).toEqual({
      incomingPaise: 250_000,
      outgoingPaise: 90_000,
      netFlowPaise: 160_000,
      entryCount: 4,
    });
    const camp = statement.byCategory.find(
      (entry) => entry.category === 'camp',
    );
    expect(camp).toMatchObject({
      incomingPaise: 50_000,
      outgoingPaise: 90_000,
      entryCount: 3,
    });
    expect(
      statement.rows.find((row) => row.transaction.id === 'original')?.state,
    ).toBe('corrected');
    expect(
      statement.rows.find((row) => row.transaction.id === 'replacement')?.state,
    ).toBe('replacement');
  });

  it('never invents an opening balance and treats the difference as net flow only', () => {
    const statement = buildFinancialStatement({
      transactions: [transaction({ amountPaise: 100 })],
      activities: [],
      filters: emptyFinancialFilters(),
    });
    expect(statement.totals.incomingPaise).toBe(100);
    expect(statement.totals.outgoingPaise).toBe(0);
    expect(statement.totals.netFlowPaise).toBe(100);
    expect('balancePaise' in statement.totals).toBe(false);
  });
});

describe('fundraiser projection', () => {
  function detail(overrides: Partial<FundraiserDetail>): FundraiserDetail {
    return {
      id: 'detail-1',
      mainActivityId: 'main-1',
      couponsIssued: null,
      couponsSold: null,
      couponsReturnedUnsold: null,
      ticketPricePaise: null,
      collectionAmountPaise: null,
      notes: '',
      createdAt: '2026-09-10T10:00:00.000Z',
      updatedAt: '2026-09-10T10:00:00.000Z',
      ...overrides,
    };
  }

  it('checks coupon arithmetic only when every relevant value is present', () => {
    expect(
      fundraiserQuantityIssue({
        couponsIssued: null,
        couponsSold: 10,
        couponsReturnedUnsold: 0,
      }),
    ).toBeNull();
    expect(
      fundraiserQuantityIssue({
        couponsIssued: 10,
        couponsSold: 8,
        couponsReturnedUnsold: 3,
      }),
    ).toContain('cannot be greater');
    expect(fundraiserExpectedPaise({ couponsSold: null, ticketPricePaise: 100 })).toBeNull();
    expect(fundraiserExpectedPaise({ couponsSold: 8, ticketPricePaise: 100 })).toBe(
      800,
    );
  });

  it('uses ledger rows linked to the event and its subactivities without adding the collection note', () => {
    const main: Activity = {
      id: 'main-1',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: 'Health Camp',
      description: '',
      status: 'active',
      targetMinutes: null,
      fundingCategory: 'fundraised',
      sortOrder: 1,
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    };
    const child: Activity = {
      ...main,
      id: 'child-1',
      parentActivityId: 'main-1',
      name: 'Health Camp Team',
      fundingCategory: null,
      sortOrder: 2,
    };
    const report = buildFundraiserReport({
      mainActivity: main,
      activities: [main, child],
      sessions: [
        {
          id: 'session-1',
          activityId: 'child-1',
          date: '2026-09-12',
          minutes: 120,
          description: '',
          createdAt: '2026-09-12T00:00:00.000Z',
          updatedAt: '2026-09-12T00:00:00.000Z',
        },
      ],
      attendance: [
        {
          id: 'attendance-1',
          sessionId: 'session-1',
          studentId: 'student-1',
          status: 'present',
          recordedAt: '2026-09-12T00:00:00.000Z',
          updatedAt: '2026-09-12T00:00:00.000Z',
        },
      ],
      transactions: [
        {
          id: 'incoming-1',
          academicYearId: 'year-1',
          direction: 'incoming',
          amountPaise: 100_000,
          transactionDate: '2026-09-12',
          fundingCategory: 'fundraised',
          expenseCategoryId: null,
          activityId: 'child-1',
          sessionId: null,
          description: 'Coupon collection',
          referenceNumber: '',
          counterparty: '',
          paymentMode: '',
          notes: '',
          kind: 'standard',
          reversesTransactionId: null,
          replacementForTransactionId: null,
          correctionReason: null,
          correctionDate: null,
          correctionReference: null,
          createdAt: '2026-09-12T00:00:00.000Z',
          updatedAt: '2026-09-12T00:00:00.000Z',
        },
        {
          id: 'unrelated-1',
          academicYearId: 'year-1',
          direction: 'incoming',
          amountPaise: 999_999,
          transactionDate: '2026-09-12',
          fundingCategory: 'general',
          expenseCategoryId: null,
          activityId: null,
          sessionId: null,
          description: 'Unrelated',
          referenceNumber: '',
          counterparty: '',
          paymentMode: '',
          notes: '',
          kind: 'standard',
          reversesTransactionId: null,
          replacementForTransactionId: null,
          correctionReason: null,
          correctionDate: null,
          correctionReference: null,
          createdAt: '2026-09-12T00:00:00.000Z',
          updatedAt: '2026-09-12T00:00:00.000Z',
        },
      ],
      detail: detail({
        couponsIssued: 10,
        couponsSold: 8,
        couponsReturnedUnsold: 2,
        ticketPricePaise: 12_500,
        collectionAmountPaise: 999_999,
      }),
    });

    expect(report.incomingPaise).toBe(100_000);
    expect(report.outgoingPaise).toBe(0);
    expect(report.transactions).toHaveLength(1);
    expect(report.totalMinutes).toBe(120);
    expect(report.presentCount).toBe(1);
    expect(report.expectedPaise).toBe(100_000);
    expect(report.quantityIssue).toBeNull();
  });
});

describe('schema v5 -> v6 migration', () => {
  it('adds a null funding category to existing activities and seeds expense categories', async () => {
    const name = `nss-finance-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);

    const legacy = new Dexie(name);
    legacy.version(5).stores({
      settings: 'id, updatedAt',
      meta: 'key',
      academicYears: 'id, status, startDate, endDate, label',
      actionPlans: 'id, &academicYearId, copiedFromPlanId',
      activityDefinitions:
        'id, actionPlanId, activityType, source, prescribedKey, [actionPlanId+prescribedKey], sortOrder',
      activities:
        'id, actionPlanId, [actionPlanId+parentActivityId], parentActivityId, definitionId, activityType, status, source, prescribedKey, sortOrder',
      activitySessions: 'id, activityId, date',
      students: 'id, &normalizedEnrollmentNumber, name, createdAt',
      studentEnrollments:
        'id, studentId, academicYearId, &[studentId+academicYearId], [academicYearId+status], batchLabel, status',
      activityAttendance:
        'id, sessionId, studentId, &[sessionId+studentId], status',
      meetings: 'id, academicYearId, date, linkedActivityId, linkedSessionId',
      meetingAttendance:
        'id, meetingId, studentId, &[meetingId+studentId], status',
    });
    await legacy.open();
    await legacy.table('activities').put({
      id: 'legacy-activity',
      actionPlanId: 'plan-1',
      parentActivityId: null,
      definitionId: null,
      source: 'custom',
      prescribedKey: null,
      activityType: 'community_service',
      name: 'Legacy Event',
      description: '',
      status: 'active',
      targetMinutes: null,
      sortOrder: 1,
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    });
    legacy.close();

    const db = createDatabase(name);
    openDatabases.push(db);

    expect(db.verno).toBe(7);
    const migrated = (await db.activities.get('legacy-activity')) as
      | Activity
      | undefined;
    expect(migrated?.fundingCategory).toBeNull();
    expect(await db.expenseCategories.count()).toBe(
      SEEDED_EXPENSE_CATEGORIES.length,
    );
    await expect(db.meta.get('schemaVersion')).resolves.toMatchObject({
      value: '7',
    });
  });
});

describe('funding category constants', () => {
  it('keeps the fixed funding categories', () => {
    expect(FUNDING_CATEGORIES).toEqual([
      'general',
      'camp',
      'sponsored',
      'fundraised',
    ]);
  });
});
