# Architecture - NSS Officer Desk

Status: **M8 implemented (`1.0.0`).** The app foundation, Dexie/IndexedDB data
layer, editable unit profile, academic years, annual action plans, prescribed and
custom plan definitions, recorded activities and sessions, students, enrolments,
attendance, meetings, student-hour/attendance reports, the incoming/outgoing
finance ledger, event funding categories, fundraiser records, locally generated
PDF/Excel exports and validated local backup/restore exist. No export placeholder
remains.

## 1. Goals and constraints

- One Programme Officer, one phone, no accounts.
- All NSS data local to the device in IndexedDB.
- Full offline read/write after the app shell is installed or cached.
- No backend, cloud database, hosted API, analytics, telemetry, sync or remote
  assets.
- Auditable calculations and financial corrections.
- Mobile-first, accessible UI that remains usable on a small screen.
- Maintainable, typed, testable code that one developer can evolve safely.

The local-only requirement is architectural, not a setting. A feature that needs
a network data path is out of scope.

## 2. Existing scaffold and stack decision

The repository already contains a working, verified PWA scaffold:

| Concern | Current choice |
| --- | --- |
| Build | Vite 8 |
| Language | TypeScript 5.9, strict, `noUncheckedIndexedAccess` |
| UI | Lit 3 web components + `@material/web` 2.5 (Material 3) |
| Styling | M3 design tokens + app CSS; locally bundled Roboto |
| Routing | Dependency-free hash router (`#/...`) |
| PWA | `vite-plugin-pwa` 2 + Workbox `generateSW` |
| Tests | Vitest (node) + `fake-indexeddb`; Playwright with installed Chrome |
| Persistence | Dexie 4 + IndexedDB, schema v6; unit profile, academic years, action plans, activity definitions, recorded activities, activity sessions, students, enrolments, subactivity attendance, meetings, meeting attendance, expense categories, financial transactions and fundraiser details |
| Validation | Zod at settings/student/meeting form and IndexedDB-row boundaries |

### Decision: keep the Lit scaffold

The recommended default for a new project was Vite + React + TypeScript. This
repository already has a smaller, working Lit + Material 3 scaffold with a
verified PWA build, accessible shell, tests and CI. Rewriting it in React would
add risk and churn without improving the local-first data model. We keep the
scaffold and add the missing data/domain layers deliberately.

Consequences:

- UI code is Lit custom elements and small render functions that return HTML
  strings, not React components.
- The existing demo task feature is disposable scaffold code. It must not become
  the domain storage pattern.
- If Lit becomes a real barrier, record a new ADR before any framework rewrite.

### Dependencies added in M1

- **Dexie 4** for the typed IndexedDB schema, transactions and migrations.
- **Zod 4** for form and stored-row validation.
- **fake-indexeddb** for repository and migration tests in Node.
- **Playwright** with the installed Chrome channel for the browser journey.
- **ESLint + typescript-eslint** for the lint gate.

A DOM test environment (jsdom or happy-dom) has not been added because component
tests are not introduced yet. Add one deliberately before testing Lit components
in isolation.

### Dependencies added in M4

- **read-excel-file** (MIT) parses `.xlsx` workbooks in the browser; the library
  is bundled locally so imported spreadsheets never leave the device. `.csv` uses
  a small in-repo RFC-4180 parser. PDF generation shipped in M7
  (`0.8.0`).

### Dependencies added in M7

- **jspdf** 4 and **jspdf-autotable** 5 generate PDF files with repeated table
  headers, page breaks and a signature/seal area.
- **write-excel-file** 4 generates `.xlsx` workbooks with real numeric and date
  cells, sheet names, sticky header rows and column widths.
- All three are bundled by Vite. No CDN, remote font, template or export
  service is used. See ADR-026.

## 3. Implemented module structure

The M1 layout replaced the flat `src/lib` + `src/pages` scaffold without a
big-bang framework rewrite.

```text
src/
  app/        # <nss-app> shell, navigation, route table
  features/   # dashboard, action-plan, activities, students, attendance, reports, settings, more
  domain/     # pure domain types and rules
  data/       # Dexie schema, migrations, repositories, Zod schemas
  shared/     # icons, theme, formatting and HTML escaping
  pwa/        # service-worker registration, storage persistence/status
```

Rules:

- `domain` has no DOM, Lit, Dexie or browser imports. It is pure and unit-tested.
- `data` owns IndexedDB and maps stored rows to domain types.
- `features` owns screens and feature orchestration; it calls repositories and
  domain functions.
- `shared` contains small reusable pieces, not a second domain layer.
- `app` wires routes and shared shell state.
- New domain tables belong in `src/data/db.ts` with an explicit schema version;
  feature code must not touch Dexie tables directly.

## 4. Data architecture

### IndexedDB through Dexie

- One database (`nss-officer-desk`) with explicit schema versions and migrations.
- M1 shipped schema v2: `settings` (unit profile, indexed by `updatedAt`) and
  `meta` (schema metadata). M2 added schema v3 with `academicYears`, `actionPlans`
  and `activityDefinitions`. M3 added schema v4 with `activities` and
  `activitySessions`. M4 added schema v5 with `students`, `studentEnrollments`,
  `activityAttendance`, `meetings` and `meetingAttendance`. M6 added schema v6 with
  `expenseCategories`, `financialTransactions`, `fundraiserDetails` and a
  per-main-activity `fundingCategory`. Every upgrade path is tested with fixture
  data, most recently v5 -> v6.
- Tables are typed; repositories expose intention-revealing operations rather
  than raw table access from components.
- All multi-record writes (plan copy, prescribed import, attendance save, import
  commit, reversal/replacement, restore) run in an IndexedDB transaction.
- Never report "saved" until the transaction commits.
- `localStorage` is limited to non-sensitive UI preferences such as theme. The
  legacy demo task key is removed on first load. It is never used for student,
  attendance, plan, activity or financial records.

### Tables

The final schema follows `docs/DOMAIN_MODEL.md`. M1 implements `settings` and
`meta`; M2 implements `academicYears`, `actionPlans` and `activityDefinitions`;
M3 implements `activities` and `activitySessions`; M4 implements `students`,
`studentEnrollments`, `activityAttendance`, `meetings` and `meetingAttendance`;
M6 implements `expenseCategories`, `financialTransactions`,
`fundraiserDetails` and the activity `fundingCategory` column.

Add indexes for the queries the UI actually needs, for example:

- activities by `actionPlanId`, `parentId`, `activityType`;
- sessions by `activityId`, `sessionDate`;
- attendance by `sessionId`, `studentId`;
- students by normalized `enrollmentNumber`;
- enrollments by `academicYearId`, `studentId`;
- transactions by `academicYearId`, `transactionDate`, `direction`,
  `fundingCategory`, `activityId`.

### Migrations

- Bump the Dexie version for every schema change.
- Test at least one real upgrade path with fixture data.
- Never destroy user data in a migration without an explicit, documented
  decision and user-visible confirmation.
- Keep a backup/export path before risky migrations once backup exists.

### Validation

Zod validates settings form input and stored settings rows today. Use the same
boundary rule for Excel import rows, restore files and external configuration.
Repository methods still enforce domain invariants because typed calls can still
carry invalid combinations. A failed validation or write must be visible; never
show a success state for an uncommitted change.

### Dates, hours and money

- Date-only: `YYYY-MM-DD` strings stored and compared as strings.
- Audit timestamps: ISO-8601 instants.
- Durations: integer minutes. Decimal-hour input is converted once at the edge;
  display converts minutes to hours with a fixed precision.
- Money: integer paise. Parse rupee input to paise once at the edge; format for
  display only.
- No floating-point accumulation of hours or money anywhere.

### Persistence and eviction

- Request persistent storage with `navigator.storage.persist()` where supported.
- Handle denial or unsupported APIs gracefully and explain that the browser may
  evict local data under storage pressure.
- Show storage usage where useful.
- Manual backup/restore is the recovery path; there is no cloud copy.

### Backup and restore

- `src/domain/backup.ts` defines the versioned snapshot envelope, table order,
  preview counts and pure integrity rules (references, duplicate ids, unique
  student/enrolment/attendance/category keys and one active year).
- `src/data/schemas.ts` validates every backup table with the same strict Zod
  schemas used at the repository boundary.
- `src/data/backup-repository.ts` reads all domain tables inside one IndexedDB read
  transaction, rejects a backup whose schema version is newer than the app, and
  writes restore in one transaction. Replace clears and rewrites the tables;
  merge writes only rows whose primary key is missing locally. A failed restore
  rolls back and is reported as a failure.
- `src/features/backup/backup-controller.ts` owns the preview, confirmation and
  cancellation state. Nothing is written until the officer explicitly chooses
  replace or merge.
- The Settings page shows per-table preview counts, visible validation errors and
  the final restore result. After a restore the shell reloads every controller so
  the screens reflect the written records immediately.

## 5. Domain calculation architecture

All dashboards, registers and exports call the same pure functions in
`src/domain`.

Examples:

- `activityMinutesByType(year, type)`
- `definitionProgress(definition)`
- `studentActivityMinutes(student, year)`
- `studentMeetingMinutes(student, year)`
- `buildFinancialStatement({ transactions, activities, filters })`
- `buildFundraiserReport({ mainActivity, activities, sessions, attendance, transactions, detail })`

No component may contain its own total logic or a hard-coded dashboard number.
Report filters are passed explicitly to the shared functions, and the applied
filters are printed in the output.

## 6. Offline and PWA architecture

### Current implementation

- `vite-plugin-pwa` generates the manifest and a Workbox service worker.
- The full build output is precached: HTML, JS, CSS, fonts, icons, manifest.
- `navigateFallback: /index.html` keeps hash routes working offline.
- Registration uses `registerType: 'prompt'` with a user-visible update snackbar.
- The app requests persistent storage where supported, shows persistence/quota
  status and handles denial or unsupported APIs without blocking local use.
- The shell shows online/offline status and whether the cache is ready.
- The service worker is skipped in `vite dev`; test with `npm run build` and
  `npm run preview`.
- `scripts/verify-build.mjs` fails if the manifest is not installable, icons are
  wrong, the shell is not precached, or built HTML/CSS/JS references a remote
  origin.
- The bundle-size guard is a 2 MiB total `dist` budget. M7's three export
  libraries bring the build to roughly 1.8 MiB; raising the budget needs a new
  ADR and a deliberate size review.

### Runtime data path

- Data reads/writes go to IndexedDB only.
- The app shell and all assets come from the local origin/cache.
- Network status is displayed but is not a gate for reading or writing.
- Exports are generated locally as Blob downloads.
- Backup JSON is read from and written to local files only; restore validates it
  before a single local transaction writes anything.
- No background sync, push, remote logging or remote error reporting.
- There is no runtime network request for data.

### Secure context and installation

Service workers and standard PWA installation generally require a secure context
(HTTPS or localhost). The chosen static host is **GitHub Pages**, served from the
repository project path (`/NSS-App/`). The deployment workflow sets
`GITHUB_PAGES_BASE=/NSS-App/`; Vite applies it to assets and the PWA manifest, and
the service-worker navigation fallback moves under the same path. Local builds
without that variable stay at `/`.

Viable options to discuss with the user:

1. **HTTPS static hosting.** GitHub Pages hosts only the static app files;
   application data remains on-device. The deployment workflow is in
   `.github/workflows/pages.yml` and the user must enable Pages with the GitHub
   Actions source.
2. **Local wrapper.** A native shell or local packaging option if strict local
   installation is required. Requires explicit approval and adds toolchain/SDK
   requirements.
3. **Localhost development only.** Useful for development, not a phone install
   strategy.

Do not claim that an HTTP LAN URL or `file://` is a reliable install path. Do not
deploy, host, publish or configure any external service without approval.

## 7. UI architecture

- Keep the mobile-first Material 3 shell: top app bar, five-destination bottom
  navigation, safe-area insets and a 640 px content column. Secondary modules sit
  behind More so the bar stays usable on a phone.
- Add routes by feature, not by desktop-style dashboard panels.
- Use semantic HTML and accessible labels. Preserve visible focus states and
  touch-friendly targets.
- Preserve the current delegated event-handling approach or introduce a small
  feature controller pattern; do not let one shell file grow without bound.
- Render user-entered text through the existing escaping helpers or safer DOM
  APIs. Never interpolate untrusted values into HTML unescaped.
- Distinguish prescribed/custom, present/absent, income/expense and linked/
  unlinked states with text and shape, not colour alone.
- Use dialogs for destructive/irreversible actions and show the exact
  consequence.

## 8. Reporting and export architecture

- Reports are built from domain projections, not from UI state or ad-hoc queries.
  M5 implements this with `src/domain/student-hours.ts` and the Reports
  controller; M6 adds `src/domain/finance.ts` with the Finance controller. The
  page renders only the returned projections.
- PDF and Excel exports consume the same projections as the on-screen report.
- `src/features/exports/export-document.ts` is a pure, format-neutral document
  model (header, filters, sheets, tables, columns, rows, totals). Builders in
  `export-documents.ts` read the existing `ActionPlanView`, `ActivitiesView`,
  `ReportsView`, `StudentsView` and `FinanceView`; they never re-add hours or
  money. `export-pdf.ts` and `export-xlsx.ts` only render that model.
- Report headers include configurable school name, NSS unit number, Programme
  Officer name, academic year and generation date. PDFs include
  signature and school-seal spaces.
- PDF layout repeats table column headers on every page, switches to landscape
  when a table is wide, keeps numeric cells right aligned and repeats the
  document header when a new table starts a page.
- Excel workbooks contain only a header row plus data rows (and a totals row
  where provided) — no title, filter or notes rows. They use meaningful sheet
  names, real numeric and date cells, column widths, a sticky header row and
  no gridlines. No screenshot or image-based cell is exported.
- Reports have no filters or export options: every report and export is the
  complete current (active) academic year. Report columns carry an English
  label plus an optional Malayalam label (`labelMl`); both renderers localise
  headings and totals labels with the chosen language
  (`src/shared/report-language.ts`).
- PDF money/dates stay ASCII-safe (`Rs`, `DD MMM YYYY`) for device-independent
  formatting. For text itself, jsPDF's built-in Helvetica stays vector for
  WinAnsi text; runs it cannot encode (Malayalam, `₹`, …) are shaped by the
  browser canvas with the locally bundled Noto Sans Malayalam webfont and
  embedded as ~288 dpi transparent image runs over the jsPDF/AutoTable layout
  (`src/features/exports/export-pdf.ts`, ADR-030). Embedding a Unicode TTF in
  jsPDF alone is not sufficient: jsPDF maps code points to glyphs with no
  complex-script shaping. Excel preserves full Unicode text and numeric
  values, including Malayalam headings.
- Generation and download failures are returned to the shell and shown in a
  snackbar; a failed export never reports success.
- Do not add an export library that loads code, fonts or templates from a CDN.

## 9. Error handling and observability

- Catch IndexedDB quota/open/transaction failures and tell the user what was and
  was not saved. Never show a fake success state.
- Catch export generation/download failures.
- Handle service-worker registration/update failures without blocking local use.
- Show validation errors next to the offending field/row, with accessible text.
- Do not log student phone numbers, dates of birth, financial details or imported
  row contents. Log only non-sensitive codes/messages in development.
- No analytics, telemetry or remote crash reporting.

## 10. Testing strategy

Current reality: Vitest runs with `environment: 'node'` and covers pure helpers,
templates, routing, storage status, repositories, every Dexie migration path,
calculator fixtures, exports and backup validation/restore with `fake-indexeddb`.
Playwright with the installed Chrome channel covers the browser journey: shell
load, every module route, backup download/preview/merge, settings persistence
across reload and an offline reload after a successful first load. No
jsdom/happy-dom DOM environment is configured yet.

Target:

- **Domain unit tests**: hours, double counting, attendance, student-hour
  derivation, academic-year history, funding inheritance, financial corrections,
  money/date conversions.
- **Data tests**: Dexie schema, transactions, uniqueness constraints, at least one
  migration path, import preview/commit.
- **Component/integration tests**: add jsdom or happy-dom and test critical forms
  and Lit components with accessible queries.
- **End-to-end tests**: Playwright for critical journeys and offline reload where
  the environment supports it. Do not make CI depend on an unavailable browser
  without documenting the requirement.
- **Build verification**: keep `npm run verify` green. It is the release gate for
  lint, tests, installability, precache and no-remote-origin checks.
- **Browser PWA check**: install/preview manually where possible; a passing build
  audit is not proof that a specific phone installs the app.

Test commands are listed in `AGENTS.md` and `README.md`.

## 11. Security and privacy model

- Trust boundary: the device and browser profile. There is no server-side access
  control and no remote copy.
- Anyone with access to the unlocked device/browser profile can read the data.
  This is inherent in the no-login requirement; explain it in the privacy/backup
  guidance.
- Browser profile deletion, storage eviction or lost device can lose data. Manual
  backup is the mitigation.
- Keep sensitive values out of logs, URLs, analytics and error reports.
- Validate restore/import files before writing; show a preview and confirmation.
- Do not add third-party runtime scripts, remote fonts, CDN assets or hosted
  components.

## 12. Deployment status

No deployment is approved. The repository can be built as a static site in
`dist/`, but choosing a host, domain, HTTPS setup, local wrapper or install method
requires the officer's phone OS/browser and explicit user approval.

Before M8 installation work, record the answer to:

- Phone OS and browser version.
- Whether static HTTPS hosting is acceptable while keeping records local.
- Whether the app must be installable without any hosting at all.
- Whether a native/local wrapper is acceptable.

## 13. Key architecture decisions

See `docs/DECISIONS.md` for the ADR list. The most important ones are:

- Keep the existing Lit/Material 3 scaffold rather than rewrite in React.
- Use Dexie/IndexedDB, never `localStorage`, for domain data.
- Keep domain calculations pure and shared by dashboards and reports.
- Store minutes and paise as integers.
- Preserve prescribed definitions and historical years immutably.
- Treat meeting plan hours and student hours as explicit, labelled contributions.
- Keep the runtime data path local; installation/hosting is unresolved.
