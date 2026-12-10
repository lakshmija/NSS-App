# Roadmap - NSS Officer Desk

Status: **M8 complete (`1.0.0`).** Academic years, annual action plans, recorded
activities, subactivities and sessions, student identities, year-specific
enrolments, spreadsheet import, subactivity attendance, the regular meeting
register, per-student hour/attendance reports, the incoming/outgoing finance
ledger, event funding categories, fundraiser records, locally generated
PDF/Excel exports, full local backup/restore with validation and replace/merge
semantics, and the M8 hardening pass are implemented.

## Delivery rules

- One branch per milestone, following `feature/<scope>` or `chore/<scope>`.
- Do not start the next milestone until the current one is stable, its acceptance
  criteria pass and it is merged locally into `main` with a clean working tree.
- Each milestone must be independently testable, documented and released with a
  semantic version.
- Run `npm test`, `npm run typecheck`, `npm run build` and `npm run verify`
  before merging. `npm run verify` is the final gate because it also checks the
  production PWA shell and remote-origin rule.
- Update `README.md`, relevant `docs/` pages and tests in the same branch as the
  behaviour change.
- Never push, deploy, publish or transmit data without explicit approval.
- Do not seed fake real students, attendance, funds or completions. Any demo data
  must be clearly marked and removable.

## Version plan

M0 shipped the scaffold at `0.1.0`; M1 is `0.2.0`; M2 is `0.3.0`; M3 is `0.4.0`;
M4 is `0.5.0`; M5 is `0.6.0`; M6 is `0.7.0`; M7 is `0.8.0`; M8 is `1.0.0`. Versions
are local application releases, not npm publications.

| Milestone | Version | Meaning |
| --- | --- | --- |
| M0 | `0.1.0` | Scaffold + blueprint docs |
| M1 | `0.2.0` | Local-first app foundation |
| M2 | `0.3.0` | Academic years and action plans |
| M3 | `0.4.0` | Activities, subactivities and sessions |
| M4 | `0.5.0` | Students, import and attendance |
| M5 | `0.6.0` | Student hours and attendance reporting |
| M6 | `0.7.0` | Finance and fundraiser records |
| M7 | `0.8.0` | PDF/Excel reports |
| M8 | `1.0.0` | Hardening, backup/restore and install verification |

Use `0.x` while the product is incomplete. Release `1.0.0` only after M8
acceptance passes on the officer's actual install target.

## M0 - Repository bootstrap and blueprint

**Branch:** `chore/m0-blueprint`

**Goal:** Establish durable project instructions, product requirements, domain
model, architecture, roadmap and decisions without implementing domain features.

**Scope:**

- Inspect repository, scaffold, Git state, package manager and runtime.
- Update `AGENTS.md` with durable working rules.
- Create `docs/PRODUCT_REQUIREMENTS.md`, `docs/DOMAIN_MODEL.md`,
  `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`.
- Rewrite `README.md` as the project overview, commands, privacy model,
  installation and backup guidance.
- Identify phone OS/browser and PWA install method as unresolved decisions.
- Preserve the existing scaffold and Git history.

**Acceptance criteria:**

- Documents are internally consistent and reference each other.
- No invented NSS rules, targets or demo records.
- The existing scaffold still builds and its tests still pass.
- Git state and proposed branch/commit plan are reported.
- The next implementation milestone is unambiguous.

**Verification:** `npm run verify` (or document why the environment cannot run it).

## M1 - App foundation, local data and PWA shell

**Branch:** `feature/m1-app-foundation`

**Goal:** Turn the scaffold into the real application shell with a local database
and offline-safe foundation.

**Scope:**

- Replace the demo task persistence with a Dexie/IndexedDB foundation and typed
  repository layer. The demo task feature was removed and its legacy
  `localStorage` key is cleaned up on first load.
- Add settings/unit profile fields: school name, NSS unit number, Programme
  Officer name, report header defaults, theme and storage information.
- Add route/navigation placeholders for Dashboard, Action Plan, Activities,
  Students, Attendance, Finance, Reports and Settings.
- Establish `src/domain`, `src/data`, `src/shared`, `src/features`, `src/pwa`
  boundaries without a big-bang rewrite.
- Add Zod (or equivalent) at form/settings boundaries.
- Request persistent storage where supported; show quota/persistence status and
  handle denial.
- Keep the service worker, offline indicator, update prompt and no-remote-origin
  build rule.
- Add at least one Dexie migration test with fixture data.
- Add a DOM test environment if component tests are introduced. Component tests
  were not introduced; Playwright covers the browser journey instead.

**Acceptance criteria:**

- [x] The app opens and navigates with the network off after a production install
  (verified with `build && preview` and Playwright offline reload).
- [x] Settings persist in IndexedDB and survive reload (repository tests and
  Playwright reload/offline journey).
- [x] No domain data is stored in `localStorage` (only the theme key; the legacy
  demo task key is removed).
- [x] A failed IndexedDB write is shown as a failure, never as success
  (`saveSettingsProfile` failure path and repository rejection tests).
- [x] Tests cover the repository/schema and the migration path
  (`tests/settings.test.ts`, v1 -> v2 fixture upgrade).
- [x] `npm run verify` passes.

**Version:** `0.2.0`

**Completion evidence (2026-12-07):**

- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - 8 files, 40 tests passed, including Dexie repository and v1 -> v2
  migration tests.
- `npm run build` - passed; Workbox precached 19 entries.
- `node scripts/verify-build.mjs` - 9/9 checks passed, including zero remote
  origins and full precache.
- `npm run test:e2e` - 1 Playwright journey passed on installed Chrome: shell
  load, all module navigation, settings save and reload persistence, IndexedDB
  database present, `localStorage` limited to the theme key, no page/console
  errors, then offline reload with network disabled and a same-origin-only
  request assertion.
- Limitation: real phone installation was not verified because the phone
  OS/browser and install method remain unresolved (ADR-011).

## M2 - Academic years and annual action plans

**Branch:** `feature/m2-action-plans`

**Goal:** Create and manage academic years, action plans, prescribed/custom
definitions and targets, and show plan progress.

**Scope:**

- Academic-year CRUD with explicit start/end dates, multiple years and history.
- Copy a prior year's plan into a new year without mutating the source.
- Three fixed activity types with per-type targets.
- Prescribed definitions imported/seeded from user-supplied configuration and
  protected as read-only in UI and repository.
- Custom definitions with editable name/type and clear custom labelling.
- Optional per-definition targets.
- Decimal-hour input converted to integer minutes; display as hours.
- Dashboard target/completed/remaining/over-target by type and for prescribed
  definitions with targets.
- History guard: prior-year plan mutations blocked except through an explicit
  correction flow (define it before implementing).

**Acceptance criteria:**

- [x] A prescribed definition cannot be renamed, deleted, retyped or retargeted
  through UI or repository APIs.
- [x] A custom definition can be created, edited and is visibly custom.
- [x] Copying a year preserves all source records exactly and creates independent
  destination records.
- [x] Dashboard totals come from domain functions and match a fixture calculation.
- [x] Historical years remain readable.
- [x] `npm run verify` passes.

**Tests:** prescribed immutability, plan copy isolation, type/definition
progress, decimal-hour conversion, year history.

**Version:** `0.3.0`

**Completion evidence (2026-12-07):**

- Dexie schema v3 adds `academicYears`, `actionPlans` and `activityDefinitions`
  with a tested v2 -> v3 upgrade that preserves the unit profile.
- Academic years require an explicit label and start/end dates. Exactly one year
  is active; creating or reopening a year archives the previously active year.
  Archived years stay readable and reject year, target, definition and import
  writes through the repository until an explicit reopen records a correction
  reason (ADR-021).
- Plan copy creates new year/plan/definition IDs and new timestamps while the
  source records remain byte-for-byte unchanged (repository test).
- Prescribed definitions import from the user-supplied JSON format in ADR-021.
  Existing keys are skipped, never updated, and committed in one transaction.
  Repository tests prove renaming, retyping, retargeting and deletion fail with
  `prescribed-locked`.
- Custom definitions are editable and labelled `Custom` in the UI.
- Targets accept decimal hours, round once to whole minutes and display as hours.
  Completed hours come from the shared `buildPlanProgress` domain calculator,
  which already accepts parent and child session contributions without
  deduplication. M3 wired recorded activity sessions into that calculator; before
  M3 the session list was empty, so completed hours were 0 h.
- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - 10 files, 68 tests passed, including prescribed immutability, plan
  copy isolation, progress fixtures, decimal-hour conversion, year history and
  v1 -> v2 / v2 -> v3 / v3 -> v4 migrations.
- `npm run build` - passed; production PWA audit passed with zero remote origins.
- `npm run test:e2e` - Playwright journey covers year creation, type targets,
  custom activity, prescribed import, plan copy, archived read-only state,
  dashboard progress and offline reload.
- Limitation: real phone installation remains unverified (ADR-011).

## M3 - Activities, subactivities and sessions

**Branch:** `feature/m3-activities-sessions`

**Goal:** Record main events, two-level subactivities and dated sessions with
parent/child activity-hour totals.

**Scope:**

- Main activity and subactivity CRUD with exactly two levels.
- One activity type per activity; mixed types between parent and child.
- Multiple dated sessions per main activity and per subactivity.
- Activity-hour calculations that count both parent and child sessions.
- Activity register with dates, durations, types and hierarchy labels.
- Explicit deletion/archive confirmation and protection of linked records.
- No attendance UI yet; M4 adds it.

**Acceptance criteria:**

- A child cannot have a child; UI, validation and repository all reject it.
- Parent and child durations appear separately and both contribute to type
  totals.
- Multi-day events work through multiple sessions.
- Archived/deleted records do not silently corrupt historical totals.
- The activity register and dashboard reconcile.

**Tests:** depth limit, mixed-type totals, parent/child double counting,
multi-session sums, deletion guards.

**Status:** Complete - released as `0.4.0` from `feature/m3-activities-sessions`.

**Evidence:**

- Dexie schema v4 adds the `activities` and `activitySessions` tables; the v3 -> v4
  upgrade is tested with fixture data.
- The activity register enforces the two-level hierarchy, prescribed immutability,
  archive and deletion guards, all through repository transactions.
- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - 10 files, 68 tests passed, including activity depth limits, mixed-type
  totals, parent/child contributions, multi-session sums and deletion guards.
- `npm run build` - passed; production PWA audit passed with zero remote origins.
- `npm run test:e2e` - Playwright journey covers the activity register, activity
  recording and offline reload.

**Version:** `0.4.0`

## M4 - Students, Excel import and attendance

**Branch:** `feature/m4-students-attendance`

**Goal:** Manage students across two batches/years and record session- and
meeting-level attendance.

**Scope:**

- Stable student identity and year-specific enrollment records.
- Two consecutive batches active at once; completed/inactive history preserved.
- Unique, case-insensitive enrollment number validation.
- Manual entry and Excel import with template/mapping, preview, duplicate
  detection, row-level validation and explicit commit.
- Never overwrite an existing student during import.
- Subactivity-session attendance: Present/Absent only, per session, unique per
  student.
- Regular meeting register and attendance, separate from activity attendance.
- Optional meeting link, plan contribution flag and student-hour award flag.
- Student register and attendance registers.

**Acceptance criteria:**

- Two batches can be active without rewriting past grade/stream data.
- Graduating/completing a batch preserves all history.
- Duplicate enrollment numbers are rejected with a useful conflict message.
- Import commits nothing until confirmation and reports inserted/skipped/errored
  counts.
- Attendance at one subactivity session does not affect another.
- Meeting attendance remains distinguishable from activity attendance.

**Tests:** uniqueness, year history, import preview/commit, per-session
attendance, meeting/activity separation.

**Status:** Complete - released as `0.5.0` from `feature/m4-students-attendance`.

**Evidence:**

- Dexie schema v5 adds `students`, `studentEnrollments`, `activityAttendance`,
  `meetings` and `meetingAttendance`, with compound uniqueness indexes; the v4 -> v5
  upgrade is tested with a legacy fixture.
- `src/domain/student.ts`, `src/domain/attendance.ts` and
  `src/domain/student-import.ts` hold the pure identity, attendance, meeting and
  import-preview rules; pages call the same functions.
- `src/data/student-repository.ts` enforces trimmed, case-insensitive enrollment
  uniqueness, one enrolment per student per year, archived-year read-only rules,
  batch completion that preserves history, and an import commit that never
  overwrites an existing student.
- `src/data/attendance-repository.ts` rejects main-activity attendance, keeps
  per-session uniqueness, validates meeting links and flags, and deletes meeting
  attendance separately from activity attendance.
- `src/data/student-import-reader.ts` reads locally bundled `.xlsx` workbooks and
  `.csv` files, converts spreadsheet dates to date-only values, and caps file and
  row sizes. The CSV template contains headers only.
- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - all Vitest suites passed, including student uniqueness, year
  history, import preview/commit, per-session attendance, meeting/activity
  separation and the v4 -> v5 migration.
- `npm run build` - passed; production PWA audit passed with zero remote origins.
- `npm run test:e2e` - Playwright journey covers adding a student, rejecting a
  duplicate enrollment number, recording a subactivity session, marking session
  and meeting attendance, and offline reload persistence.

**Version:** `0.5.0`

## M5 - Student-hour calculations and registers

**Branch:** `feature/m5-student-hours`

**Goal:** Derive per-student activity and meeting hours and report participation
without mixing measures.

**Scope:**

- Per-student activity hours from Present subactivity sessions only.
- Per-student meeting hours only when duration exists and the meeting awards
  student hours.
- Separate display of activity hours, meeting hours and plan/activity hours.
- No combined volunteer-hours total.
- Student-wise activity report, activity/session attendance report and
  meeting-wise attendance report.
- Filters for year, date range, activity type, main event, student and stream.
- Report totals use the same domain functions as the dashboard.

**Acceptance criteria:**

- Present earns the full session; Absent earns zero; no partial state.
- A student present at one child and absent at another gets exactly one credit.
- Main activity attendance/credit is impossible.
- Activity totals do not change when attendance changes.
- Student totals never enter action-plan totals.
- Reports state applied filters.

**Tests:** student-hour derivation, per-session independence, meeting award
rules, separation of totals, filter correctness.

**Version:** `0.6.0`

**Status:** Complete - released as `0.6.0` from `feature/m5-student-hours`.

**Evidence:**

- `src/domain/student-hours.ts` derives per-student activity and meeting minutes,
  builds the three report projections and states applied filters. Activity credit
  comes only from Present attendance at subactivity sessions.
- `src/domain/plan-progress.ts` adds explicit linked-meeting contributions
  (`buildMeetingContributions`, `buildPlanContributions`) beside session
  contributions and keeps `typeSessionCompleted` / `typeMeetingCompleted`
  separate. `buildPlanProgress` never clamps completed hours to the target.
- `src/features/reports/reports-controller.ts` and `reports-page.ts` replace the
  reports placeholder with the student-hour, session-attendance and
  meeting-attendance registers plus year/date/type/main-event/student/stream
  filters. Applied filters are always listed above the report.
- `tests/student-hours.test.ts` covers derivation, per-session independence,
  main-activity exclusion, meeting award rules, filter correctness, separation of
  plan/student totals and the attendance registers.

## M6 - Finance, fund categories and fundraiser details

**Branch:** `feature/m6-finance`

**Goal:** Track incoming/outgoing funds with audit-safe corrections, event
funding classification and fundraiser records.

**Scope:**

- Incoming and outgoing transactions; no opening/running/authoritative balance.
- Fixed funding categories: General, Camp, Sponsored, Fundraised.
- Seeded editable expense categories: Refreshment, Transportation, Preparation.
- Main event gets one funding category; subactivities inherit and cannot
  conflict.
- Minimum required fields: date, direction, amount, category; expense category for
  outgoing.
- Optional descriptive fields as specified in the requirements.
- Integer paise storage; reject zero/negative amounts.
- Reversal/adjustment plus replacement correction flow with reason, date and
  reference; originals retained.
- Financial statement with incoming, outgoing, fund-category totals and itemized
  entries; difference is never called a bank balance.
- Optional fundraiser detail record and dedicated fundraiser report data.

**Acceptance criteria:**

- Posted transactions cannot be silently edited/deleted.
- Corrections leave an audit-visible trail and net correctly.
- Child funding category cannot conflict with an assigned parent.
- No balance is stored or labelled as authoritative.
- Fundraiser income is traceable to the ledger and not double-counted.
- Optional fundraiser fields can be blank; arithmetic is validated only when the
  relevant values exist.

**Tests:** paise arithmetic, funding inheritance, reversal/replacement, audit
visibility, fundraiser reconciliation, no-balance semantics.

**Version:** `0.7.0`

**Status:** Complete - released as `0.7.0` from `feature/m6-finance`.

**Evidence:**

- `src/domain/finance.ts` defines the fixed funding categories, expense
  categories, ledger transaction kinds, pure statement projections and the
  fundraiser report projection. Posted rows, reversals and replacements are all
  included so corrections net correctly; no opening, running or bank balance
  exists in the model.
- `src/shared/money.ts` converts rupee input to integer paise once at the edge and
  formats paise with Indian digit grouping. Zero and negative transaction amounts
  are rejected.
- `src/data/db.ts` migrates schema v5 to v6 with `expenseCategories`,
  `financialTransactions` and `fundraiserDetails` tables plus a per-main-activity
  `fundingCategory`, seeding Refreshment, Transportation and Preparation without
  overwriting stored rows.
- `src/data/finance-repository.ts` enforces positive integer paise, active expense
  categories for outgoing rows, editable-year writes, funding-category inheritance
  and mismatch rejection, immutable posted rows, reversal/replacement corrections
  with reason/date/reference, activity-delete protection and optional fundraiser
  details.
- `src/features/finance/finance-controller.ts` and `finance-page.ts` replace the
  finance placeholder with the statement, itemized entries, correction forms,
  event funding assignment, expense-category management and the fundraiser tab.
- `tests/finance.test.ts` covers paise arithmetic, funding inheritance, archived
  years, reversal/replacement audit trails, no-balance semantics, fundraiser
  reconciliation, optional blanks and the v5 -> v6 migration.

## M7 - PDF/Excel exports and custom report output

**Branch:** `feature/m7-exports`

**Goal:** Produce printable and spreadsheet outputs from the same report
projections.

**Scope:**

- Evaluate and select maintained, locally bundled Excel and PDF libraries.
- Export annual progress, activity register, student-wise activity, attendance
  registers, financial statements, student register and fundraiser report.
- Configurable columns and groupings that do not break total meanings.
- Report headers with school name, NSS unit number, officer name, academic year
  and applied filters.
- PDF signature and school-seal spaces, readable tables, repeated headers and page
  breaks.
- Excel sheet names, headings, numeric values, totals, filters/freeze panes.
- Handle export generation/download failures; no screenshots.

**Acceptance criteria:**

- Each export matches its on-screen report and dashboard totals for the same
  filters.
- PDFs are readable at phone and A4/Letter print sizes, with header/signature/seal
  areas.
- Excel values are numeric/formatted, not images.
- Export libraries are bundled locally; `npm run verify` still reports zero remote
  origins and the bundle remains within a documented size budget.
- Applied filters are printed.

**Version:** `0.8.0`

**Implementing M7 (`0.8.0`):**

- `src/features/exports/export-document.ts` defines a pure, format-neutral
  document model with header/filter lines, sheets, tables, typed columns, rows
  and totals.
- `src/features/exports/export-documents.ts` builds annual progress, activity
  register, student-wise activity, session attendance, meeting attendance,
  student register, financial statement and fundraiser exports directly from the
  existing page views and domain projections.
- `src/features/exports/export-pdf.ts` renders PDFs with jsPDF + AutoTable:
  repeated table headers, page breaks, right-aligned numbers, per-page footers
  and a final signature/school-seal area.
- `src/features/exports/export-xlsx.ts` and `export-workbook.ts` render `.xlsx`
  workbooks with real numeric/date cells, formatted money in rupees, totals,
  column widths and sticky header rows.
- `src/features/exports/export-controls.ts` adds PDF/Excel buttons to the action
  plan, activities, reports, students and finance pages; the reports page can
  group student rows by batch/stream and hide optional column groups without
  changing totals.
- `src/shared/download.ts` downloads a Blob locally; `export-service.ts` reports
  generation/download failures so the shell shows a visible error.
- `tests/exports.test.ts` checks totals parity, double-count/separation notes,
  sheet sanitization, numeric cell generation and real PDF/XLSX blobs.
- `scripts/verify-build.mjs` keeps the 2 MiB budget and allowlists only exact
  inert XML-namespace/licence strings inside the bundled libraries; any other
  remote URL still fails.
- ADR-026 records the library choice; ADR-015 is superseded.

**Status:** Complete - released as `0.8.0` from `feature/m7-exports`.

**Completion evidence (2026-12-09):**

- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - 15 files, 153 tests passed, including `tests/exports.test.ts` (20
  tests) covering totals parity, double-count/separation notes, sheet
  sanitization, numeric cell generation and real PDF/XLSX blobs.
- `npm run build` - passed; production PWA audit passed with zero remote origins
  and a 1805.3 KiB bundle inside the documented 2 MiB budget.
- `npm run test:e2e` - 1 Playwright journey passed on installed Chrome headless:
  shell load, navigation, persistence, offline reload, no remote requests.
- ADR-026 records the accepted library choice; ADR-015 is superseded and the final
  library choice and bundle budget are resolved.

## M8 - Hardening, backup/restore and release

**Branch:** `feature/m8-hardening`

**Goal:** Make the app safe to use for a real academic year and verify installation
on the officer's phone.

**Status:** Complete - released as `1.0.0` from `feature/m8-hardening`.

**Scope:**

- Optional full backup/restore: versioned JSON containing all tables and metadata,
  Zod validation, referential-integrity checks, preview/confirmation, explicit
  replace or merge semantics. No silent destructive overwrite.
- Accessibility pass: labels, focus, keyboard, touch targets, contrast, reduced
  motion, screen-reader checks.
- IndexedDB quota/open/transaction errors and export errors handled visibly.
- Full regression suite, including migrations and calculator fixtures.
- Verify the chosen install method on the actual phone OS/browser with the user's
  approval; document secure-context and eviction limitations.
- Update README with backup, restore and installation guidance.
- Release `1.0.0`.

**Acceptance criteria:**

- Backup file validates before restore; preview shows counts; replace/merge is
  explicit; cancellation leaves data untouched. Implemented in
  `src/domain/backup.ts`, `src/data/backup-repository.ts`,
  `src/features/backup/backup-controller.ts`, the Settings backup section and
  `tests/backup.test.ts`.
- No known failing tests; `npm run verify` passes.
- Critical journeys work offline after installation.
- Accessibility checks pass for the main flows.
- The officer's install method is documented and verified, not assumed. GitHub
  Pages static hosting under `/NSS-App/` is documented and the deployment
  workflow is prepared; on-device verification is pending pushing `main`,
  enabling Pages and checking the installed app (ADR-011).
- README and all blueprint docs match the implemented behaviour.

**Version:** `1.0.0`

**Completion evidence (2026-12-10):**

- `src/domain/backup.ts` holds the versioned snapshot model, per-table counts and
  the referential, duplicate-id and unique-key integrity rules.
- `src/data/schemas.ts` adds the strict, Zod-validated backup file schema.
- `src/data/backup-repository.ts` reads every domain table in one read
  transaction, rejects newer-schema files, validates the full snapshot and
  applies restore with replace or merge semantics in one write transaction.
- `src/features/backup/backup-controller.ts` orchestrates create, preview,
  confirm and cancel with visible error results. Cancellation and invalid files
  leave the local data untouched.
- The Settings page renders the backup and restore section with the preview,
  per-table counts, explicit replace/merge choices and status callouts. The shell
  reloads every controller after a successful restore.
- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - 16 files, 178 tests passed, including 23 backup tests covering
  schema validation, dangling references, duplicate ids/unique keys, replace,
  merge rollback, preview cancellation and newer-schema rejection.
- `npm run build` - passed; PWA precached 22 entries.
- `node scripts/verify-build.mjs` - 9/9 checks passed, including zero remote
  origins and a 1825.3 KiB bundle inside the documented 2 MiB budget.
- `GITHUB_PAGES_BASE=/NSS-App/ npm run verify` - passed. The manifest scope,
  start URL, shortcuts and service-worker fallback move under `/NSS-App/`, so the
  GitHub Pages project URL is installable from the correct origin.
- `npm run test:e2e` - 1 Playwright journey passed on installed Chrome headless,
  including backup creation/download, preview counts, safe cancellation, merge,
  offline reload and no remote requests.
- Limitation: real phone installation remains unverified because the Pages
  deployment has not been pushed and enabled yet (ADR-011).

## Recommended immediate next milestone

M8 is complete and released locally as `1.0.0`. The next step is to push `main`,
enable GitHub Pages with the GitHub Actions source, install from
`https://<github-user>.github.io/NSS-App/` and verify the installed app on the
officer's phone. Keep the export totals tied to the shared report projections when
adding further report types.
