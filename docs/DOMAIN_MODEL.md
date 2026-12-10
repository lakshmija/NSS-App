# Domain Model - NSS Officer Desk

Status: **M8 implemented (`1.0.0`).** The `UnitProfile`, `AcademicYear`, `ActionPlan`,
`ActivityDefinition`, `Activity`, `Session`, `Student`, `StudentEnrollment`,
`ActivityAttendance`, `Meeting`, `MeetingAttendance`, `ExpenseCategory`,
`FinancialTransaction` and `FundraiserDetail` records and the versioned Dexie
schema exist. Per-student activity and meeting hours plus the student/session/
meeting report projections are implemented in `src/domain/student-hours.ts`;
financial statements and fundraiser reports are implemented in
`src/domain/finance.ts`. The M7 PDF and Excel exports of those projections are
implemented in `src/features/exports/` on top of the same domain functions. M8
adds a versioned backup snapshot over every table with referential and uniqueness
validation before restore.

This document defines the entities, relationships, invariants and calculations
that every feature must share. It deliberately avoids inventing NSS rules or
targets; prescribed definitions and targets are user-supplied records.

## 1. Modeling conventions

- IDs are opaque strings (UUIDs or equivalent stable IDs).
- Dates that represent a day are date-only strings (`YYYY-MM-DD`), not instants,
  so attendance and academic dates cannot shift across timezones.
- Audit timestamps are ISO-8601 instants stored separately from date-only fields.
- Durations are stored as **whole minutes** (`durationMinutes`). Decimal hours
  are an input/display format only (for example 90 minutes displays as `1.5 h`).
- Money is stored as **integer paise** (`amountPaise`), never floating-point
  rupees.
- Amounts are always non-negative; direction determines whether a transaction is
  incoming or outgoing.
- All derived hours and money totals are produced by pure functions in
  `src/domain` and reused by dashboards, reports and exports.

## 2. Entity overview

| Entity | Purpose |
| --- | --- |
| `UnitProfile` | School name, NSS unit number, Programme Officer name and report header defaults. |
| `AcademicYear` | One academic year with an explicit label and start/end dates. |
| `ActionPlan` | One plan owned by one academic year; may record which prior plan it was copied from. |
| `ActivityDefinition` | A prescribed or custom plan line with an activity type and optional target. |
| `Activity` | A main event or a subactivity. Maximum depth two. Has sessions. |
| `Session` | A dated duration belonging to one main activity or one subactivity. |
| `ActivityAttendance` | Present/Absent for one student at one subactivity session. |
| `Meeting` | Regular NSS meeting/training/gathering, separate from the action plan. |
| `MeetingAttendance` | Present/Absent for one student at one meeting. |
| `Student` | Stable student identity and enrollment data. |
| `StudentEnrollment` | Year/batch-specific grade, stream and status for a student. |
| `ExpenseCategory` | Editable expense classification. |
| `FinancialTransaction` | Incoming or outgoing ledger entry, including corrections. |
| `FundraiserDetail` | Optional event-specific coupon/ticket and collection details. |

### `UnitProfile` (implemented in M1)

One settings row, stored in IndexedDB and validated with Zod.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | literal `unit-profile` | Single settings row. |
| `schoolName` | string | Trimmed, at most 160 characters; may be blank before setup. |
| `nssUnitNumber` | string | Trimmed, at most 40 characters; may be blank before setup. |
| `programmeOfficerName` | string | Trimmed, at most 120 characters; may be blank before setup. |
| `reportHeaderNote` | string | Trimmed, at most 300 characters; optional report-header line. |
| `createdAt`, `updatedAt` | timestamp | Audit fields; `createdAt` is preserved across saves. |

The profile is considered configured when school name, unit number and officer
name are all non-blank. The theme preference is a separate non-sensitive UI
setting in `localStorage`; it is not part of this domain record.

## 3. Relationships

```text
AcademicYear 1 ─── 1 ActionPlan
ActionPlan   1 ─── * ActivityDefinition   (prescribed | custom)
ActionPlan   1 ─── * Activity             (main events; subactivities point to a main)
Activity     1 ─── * Session
Activity     1 ─── * Activity             (only main -> sub; never sub -> child)
Session      1 ─── * ActivityAttendance ─── 1 Student

AcademicYear 1 ─── * Meeting
Meeting      1 ─── * MeetingAttendance ─── 1 Student
Meeting      * ─── 0..1 Activity / Session  (optional plan link)

Student      1 ─── * StudentEnrollment ─── 1 AcademicYear

AcademicYear 1 ─── * FinancialTransaction
Activity     0..1 ─── * FinancialTransaction
FinancialTransaction 0..1 ─── 1 FinancialTransaction (reversal/adjustment)
Activity     1 ─── 0..1 FundraiserDetail
```

## 4. Academic year and action plan

### `AcademicYear`

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `label` | string | For example `2026-27`; supplied by the officer. |
| `startDate` | date-only | Explicit; never inferred from a calendar year. |
| `endDate` | date-only | Must be after `startDate`. |
| `status` | `active \| archived` | Archived years remain readable and reportable. |

### `ActionPlan`

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `academicYearId` | string | Unique: one plan per academic year. |
| `copiedFromPlanId` | string? | Set when created by copying a prior plan. |
| `typeTargets` | record of activity type -> target minutes | One target per activity type. |
| `notes` | string? | Optional. |
| `createdAt`, `updatedAt` | timestamp | Audit. |

Copying a prior plan creates new definition records and new target values in the
new plan. It must not mutate the source plan. The officer then edits only custom
definitions, permitted descriptive fields and the new year's targets.

### `ActivityDefinition`

A plan line, not an event. It determines what the plan expects; `Activity`
records what actually happened.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `actionPlanId` | string | Owning plan. |
| `source` | `prescribed \| custom` | Prescribed records are read-only. |
| `activityType` | `orientation \| community_service \| campus_activities` | Fixed enum. |
| `name` | string | Prescribed name is locked; custom name is editable. |
| `description` | string? | Optional. |
| `targetMinutes` | integer? | Optional per-activity target/minimum. |
| `sortOrder` | integer | Stable display order. |
| `locked` | boolean | Must be `true` for prescribed and `false` for custom; derived and enforced. |

Rules:

- A prescribed definition cannot be renamed, deleted, retyped or have its target
  changed through UI or repository methods.
- A custom definition may be edited and is visibly labelled custom.
- A custom definition must never be converted into a prescribed one by editing a
  field. Source is immutable after creation.
- If a prescribed definition has a `targetMinutes`, the dashboard shows target,
  completed and remaining for it.

## 5. Activities, subactivities and sessions (implemented in M3)

### `Activity`

One record represents either a main event or a subactivity. The hierarchy is
encoded by `parentId`; no third level exists.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `actionPlanId` | string | Owning plan/year. |
| `parentId` | string? | `null` for a main activity; otherwise points to a main activity. |
| `level` | `main \| sub` | Derived from `parentId`; persisted only if guarded. |
| `activityType` | enum | Exactly one of the three types. |
| `title` | string | User-facing name. |
| `description` | string? | Optional. |
| `definitionId` | string? | Optional link to a plan definition; type must match. |
| `fundingCategory` | enum? | Allowed only on a main activity. Children inherit. |
| `archivedAt` | timestamp? | Prefer archive over destructive deletion where history matters. |
| `createdAt`, `updatedAt` | timestamp | Audit. |

Rules:

- `parentId` may point only to an activity whose own `parentId` is `null`.
- A child activity cannot be a parent.
- A main activity and its subactivities may have different activity types.
- Attendance exists on sessions of any recorded activity. The session is the
  attendance unit; hierarchy level does not decide eligibility.
- A session's Present marks count toward plan/activity totals (through the
  session sum) and create per-student activity credit.
- A subactivity may have a different set of students at each session.

### `Session`

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `activityId` | string | Main activity or subactivity. |
| `sessionDate` | date-only | One day per session; use multiple sessions for multi-day events. |
| `durationMinutes` | integer > 0 | Full duration of this session. |
| `notes` | string? | Optional. |
| `createdAt`, `updatedAt` | timestamp | Audit. |

Every main activity and subactivity contributes through its sessions. There is no
stored activity duration field that could drift from the session sum.

### `ActivityAttendance` (implemented in M4)

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `sessionId` | string | Any recorded activity session (root or legacy subactivity). |
| `studentId` | string | Student in the relevant year/batch. |
| `status` | `present \| absent` | No partial state. |
| `recordedAt`, `updatedAt` | timestamp | Audit. |

Unique constraint: one attendance row per `(sessionId, studentId)`.

Rules:

- Present earns the full session `durationMinutes`; Absent earns zero.
- Attendance at one child session does not imply attendance at another child or
  at the parent.
- Editing attendance changes per-student credit only; it never changes activity
  hours.

## 6. Regular meetings (implemented in M4)

### `Meeting`

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `academicYearId` | string | Owning year. |
| `date` | date-only | Required. |
| `title` | string | Required. |
| `description` | string? | Optional. |
| `durationMinutes` | integer? | Optional; required for any hour contribution. |
| `linkedActivityId` | string? | Optional activity link. |
| `linkedSessionId` | string? | Optional session link; must belong to `linkedActivityId` if both are set. |
| `contributesToPlan` | boolean | Default `false`; may be true only when linked and duration > 0. |
| `awardsStudentHours` | boolean | Default `false`; may be true only when duration > 0. |
| `createdAt`, `updatedAt` | timestamp | Audit. |

### `MeetingAttendance`

Same `present | absent` model as activity attendance, unique per
`(meetingId, studentId)`.

Rules:

- Meeting attendance is always distinguishable from action-plan attendance.
- An unlinked meeting never contributes to plan/activity totals, even if it has a
  duration.
- A linked meeting contributes to plan hours only when `contributesToPlan` is
  explicitly true; reports label the contribution as meeting hours.
- A meeting contributes to per-student hours only when `durationMinutes` exists
  and `awardsStudentHours` is true. Reports show this explicitly.
- Meeting student hours and activity student hours are separate and are never
  combined into one volunteer-hours figure.
- If a meeting is merely attendance for a session that already has a duration,
  leave it unlinked or `contributesToPlan = false` to avoid unintended duplicate
  plan hours.

## 7. Students and enrolment (implemented in M4)

### `Student` (stable identity)

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `enrollmentNumber` | string | Required, trimmed; unique across all students. |
| `applicationNumber` | string? | Optional. |
| `name` | string | Required. |
| `phone` | string? | Optional; never logged. |
| `dateOfBirth` | date-only? | "School date of birth" as supplied; never logged. |
| `gender` | string? | Optional; supplied values. |
| `bloodType` | string? | Optional. |
| `nssEnrollmentDate` | date-only? | Optional. |
| `createdAt`, `updatedAt` | timestamp | Audit. |

### `StudentEnrollment` (year/batch-specific)

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `studentId` | string | Stable student. |
| `academicYearId` | string | Owning year. |
| `batchLabel` | string | For example Plus One / Plus Two; two consecutive batches may be active. |
| `grade` | string? | Year-specific class/grade. |
| `stream` | string? | Year-specific stream. |
| `status` | `active \| completed \| inactive` | Historical records remain. |
| `startDate`, `endDate` | date-only? | Optional. |

Rules:

- A student's current grade/stream is stored in the enrolment, not in `Student`,
  so prior years are not rewritten.
- Unique constraint: one enrolment per `(studentId, academicYearId)` unless a
  documented transfer/duplicate-enrolment case is added later.
- Completing or deactivating an enrolment does not delete the student, attendance,
  activity records or reports.
- Enrollment number uniqueness is case-insensitive after trimming; the error
  names the conflicting student.

## 8. Financial model

### Funding categories

`fundingCategory` is a fixed classification for this release:

- `general`
- `camp`
- `sponsored`
- `fundraised`

These are labels, not bank accounts. No balance is stored.

Rules:

- A main activity may have at most one funding category.
- A subactivity has no independent category; it inherits the parent's category.
  If the parent has no category, the child has none.
- A transaction linked to a subactivity resolves the parent's category.
- A transaction linked to a main activity uses that activity's category.
- If a linked event has an assigned category, the transaction's funding category
  must match it. Reject a mismatch instead of silently mixing categories.
- Unlinked transactions may still carry a category.
- Do not allow a child-level override that disagrees with an assigned parent.

### `ExpenseCategory`

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `name` | string | Unique, editable. |
| `active` | boolean | Inactive categories remain on historical transactions. |

Seed with `Refreshment`, `Transportation` and `Preparation`. The officer may add
more and rename seeded categories. Renaming must not change historical
transaction identity.

### `FinancialTransaction`

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `academicYearId` | string | Required. |
| `direction` | `incoming \| outgoing` | Required. |
| `amountPaise` | integer > 0 | Required; no negative amounts. |
| `transactionDate` | date-only | Required. |
| `fundingCategory` | enum | Required classification. |
| `expenseCategoryId` | string? | Required when outgoing; forbidden or ignored when incoming. |
| `activityId` | string? | Optional link to a main activity or subactivity. |
| `description` | string? | Optional. |
| `referenceNumber` | string? | Voucher/bill/reference. |
| `counterparty` | string? | Payee or received-from. |
| `paymentMode` | string? | Optional descriptive value. |
| `notes` | string? | Optional. |
| `kind` | `standard \| reversal \| adjustment` | Default `standard`. |
| `reversesTransactionId` | string? | Required for reversal entries. |
| `correctionReason` | string? | Required when reversing/adjusting. |
| `correctionDate` | date-only? | Required when reversing/adjusting. |
| `createdAt`, `updatedAt` | timestamp | Audit. |

A transaction is immutable once posted. "Corrected" is a derived state: a
transaction is corrected when another row's `reversesTransactionId` points to it.
Do not mutate the original row to record the correction.

### Correction flow

1. The original transaction remains in the ledger, unchanged.
2. A reversal entry with the opposite direction and the same positive
   `amountPaise` is posted, referencing the original.
3. A replacement entry with the corrected values is posted as `standard`.
4. The reason, correction date and reference are recorded on the correction
   entries.
5. No step hard-deletes or silently overwrites a posted transaction.

All immutable ledger rows, including reversal entries, are included in totals, so
a correction nets to zero and the replacement supplies the corrected value. An
audit view shows originals, reversals and replacements. A normal view may group a
corrected pair visually, but it must not change the totals or hide that a
correction occurred.

### Financial totals

- Incoming total: sum of all incoming ledger rows, including reversal entries.
- Outgoing total: sum of all outgoing ledger rows, including reversal entries.
- Fund-category totals: the same sums grouped by `fundingCategory`.
- Net recorded flow: incoming minus outgoing, explicitly labelled as a derived
  flow, **never** as a bank balance.
- No opening balance, running balance or inferred account balance is stored or
  presented.

Implemented by `buildFinancialStatement`, `describeFinancialFilters` and the
transaction types in `src/domain/finance.ts`; `src/data/finance-repository.ts`
enforces the write rules and corrections in one IndexedDB transaction.

## 9. Fundraiser details

### `FundraiserDetail`

One optional record per main activity.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Stable identifier. |
| `mainActivityId` | string | Unique; must be a main activity. |
| `couponsIssued` | integer? | Optional, non-negative. |
| `couponsSold` | integer? | Optional, non-negative. |
| `couponsReturnedUnsold` | integer? | Optional, non-negative. |
| `ticketPricePaise` | integer? | Optional, non-negative. |
| `collectionAmountPaise` | integer? | Optional descriptive detail; income must still be traceable to the ledger. |
| `notes` | string? | Optional. |

Rules:

- Every field is optional. Do not fabricate missing values.
- If issue, sold and returned-unsold are all present, validate
  `sold + returnedUnsold <= issued`.
- If ticket price and sold quantity are both present, the report may show an
  expected amount, but it must be labelled expected and must not be added to the
  ledger automatically.
- Income shown in a fundraiser report comes from posted `FinancialTransaction`
  records linked to the event (including its subactivities), not from separate
  unlinked totals. This prevents double counting.
- Expenses linked to the event are shown from the same ledger.

Implemented by `buildFundraiserReport`, `fundraiserExpectedPaise` and
`fundraiserQuantityIssue` in `src/domain/finance.ts`. The report includes session
minutes, Present/Absent marks, linked ledger flow and the optional detail record.

## 10. Calculation rules

All calculations operate on persisted records and are pure/testable.

### 10.1 Activity session minutes

```text
activitySessionMinutes(activity) = sum(session.durationMinutes for sessions of activity)
activitySessionMinutes(main)    = sum(session.durationMinutes for sessions of the main activity)
                                + sum(activitySessionMinutes(child) for children of main)
```

Parent and child sessions are both included. This is intentional.

### 10.2 Plan hours by activity type

```text
activityTypeMinutes(year, type) =
    sum(session.durationMinutes for every main activity and subactivity of that type in the year)
  + sum(meeting.durationMinutes for linked meetings of that type
        where meeting.contributesToPlan = true)
```

The second term is explicitly labelled "meeting contribution" in reports. It is
not part of the activity-session total. No student hours enter this calculation.

Implemented by `buildMeetingContributions` / `buildPlanContributions` in
`src/domain/plan-progress.ts`; `PlanProgress` keeps `typeSessionCompleted` and
`typeMeetingCompleted` separate from the combined `typeCompleted`.

### 10.3 Plan progress

```text
completed = activityTypeMinutes(year, type)          // or linked definition minutes
target    = plan.typeTargets[type]                    // or definition.targetMinutes
remaining = max(0, target - completed)
overTarget = max(0, completed - target)
```

Dashboard and reports must show target, completed and remaining (and over-target
when applicable) from the same function. Completed is never clamped to target in
the underlying data.

For a prescribed definition:

```text
definitionMinutes(definition) =
    sum(session.durationMinutes for activities/subactivities linked to definition)
  + eligible linked meeting contributions for those activities
```

### 10.4 Per-student activity minutes

```text
studentActivityMinutes(student, year) =
    sum(session.durationMinutes)
    for every attendance row where
        attendance.studentId = student.id
        and attendance.status = present
        and session belongs to a subactivity in the year
```

- Main activity sessions never contribute.
- Absent contributes zero.
- No partial attendance.
- Sum per student; do not combine with meeting hours or activity-type hours.

### 10.5 Per-student meeting minutes

```text
studentMeetingMinutes(student, year) =
    sum(meeting.durationMinutes)
    for every meeting attendance row where
        attendance.studentId = student.id
        and attendance.status = present
        and meeting.durationMinutes is present
        and meeting.awardsStudentHours = true
        and meeting belongs to the year
```

Show separately from activity student hours. Never display one combined volunteer
total.

Both formulas are implemented by `src/domain/student-hours.ts`
(`buildStudentHoursReport`) and consumed by the Reports screen only; action-plan
progress never reads attendance rows.

### 10.6 Worked example

Mohabath Bazaar (main, Community Service, 120 minutes):

- Ticket distribution (sub, Campus Activities, 90 minutes)
- Fund collection (sub, Community Service, 60 minutes)

Activity-type totals:

- Community Service = 120 + 60 = 180 minutes (3.0 h)
- Campus Activities = 90 minutes (1.5 h)

There is no deduplication of the parent and child. A student present only at
ticket distribution receives 90 minutes of per-student activity credit; the
parent's 120 minutes does not create credit. A student present at both children
receives 150 minutes. Activity totals and student totals are reported separately.

## 11. Invariants

These must be enforced in the data/service layer and covered by tests:

1. One academic year owns one action plan and its targets; prior-year records are
   immutable history unless explicitly corrected.
2. A prescribed activity definition is read-only. Custom activities are editable
   and separately identified.
3. Activity hierarchy has a maximum depth of two.
4. Main activity and subactivity sessions each contribute once to activity hours;
   both levels are intentionally counted.
5. Parent attendance does not exist. Student credit is derived only from Present
   status in subactivity sessions and explicitly eligible meeting sessions.
6. Absent contributes zero; Present contributes the full session duration. No
   partial attendance.
7. Activity hours and per-student activity hours are independent totals and must
   never be added together.
8. A single main event has one funding category; children inherit it.
9. No stored opening balance or authoritative running account balance exists.
10. Posted financial transactions are corrected with reversal/adjustment records,
    not silent edits/deletion.
11. Student identity and past records survive batch completion/graduation.
12. All reports use shared tested calculation functions and explicit filters.
13. No user or NSS data is sent to a network endpoint.
14. Student enrollment numbers are unique (trimmed, case-insensitive).
15. Attendance is unique per `(session, student)` and per `(meeting, student)`.
16. Session and meeting dates are date-only values and never shift timezone.
17. A meeting's plan contribution and student-hour award are explicit, visible and
    only possible under the rules in section 6.

## 12. Validation boundaries

Validate at every boundary:

- Form input (types, ranges, required fields, duplicate enrollment number).
- Excel import (row shape, dates, amounts, duplicate detection, preview totals).
- Backup restore (file version, table shape, referential integrity, counts).
- Repository writes (prescribed immutability, hierarchy depth, attendance target
  type, funding inheritance, positive amounts, correction references).

Use Zod (or an equivalent runtime validator) for unknown input. TypeScript types
alone are not validation.

### Backup snapshot

A backup is a versioned JSON envelope (`app`, `version`, `exportedAt`,
`schemaVersion`, `tables`) containing every domain table listed in section 2. It
is not a second data model: restore writes the same records back into the same
tables. Before restore, the file must pass the strict table schemas and these
integrity checks:

- every foreign key resolves to a row in the snapshot;
- no table has duplicate primary ids;
- student enrollment numbers, one-enrolment-per-student-per-year, session and
  meeting attendance pairs, expense-category names and fundraiser main-activity
  links are unique;
- at most one academic year is active;
- an action plan has one academic year and each year has one plan;
- attendance never targets a main-activity session;
- a child activity has no child of its own;
- a financial correction references its original row;
- a fundraiser detail links a main activity, not a subactivity.

Replace and merge are explicit. Replace rewrites the local tables; merge writes
only rows whose primary key is missing locally. Either mode runs in one
transaction, so a validation or storage failure leaves the existing database
unchanged. A backup whose `schemaVersion` is newer than the running app is
rejected rather than partially applied.
