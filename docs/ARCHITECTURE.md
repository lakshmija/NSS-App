# Architecture - NSS Officer Desk

Status: **Design blueprint.** The repository contains the UI/PWA scaffold only.
No IndexedDB schema or domain feature is implemented yet.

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
| Tests | Vitest (node environment) |
| CI | `npm run verify` on Node from `.nvmrc` |
| Current persistence | Demo tasks only, in `localStorage` |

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

### Dependencies to add in M1/M2

Add only after checking current stable versions, browser support and bundle size:

- **Dexie** for typed IndexedDB schema, transactions and migrations.
- **Zod** for form/import/backup validation.
- A DOM test environment (jsdom or happy-dom) when Lit components get tests.
- **Playwright** later for critical browser journeys and offline checks, if the
  environment supports installing browsers.
- Excel and PDF libraries in M7 after evaluating mobile download behaviour.

Pin dependencies in `package-lock.json`. Do not add a package that requires a
remote runtime resource.

## 3. Target module structure

Adapt the current flat `src/lib` + `src/pages` layout gradually; do not perform a
big-bang rewrite.

```text
src/
  app/        # <nss-app> shell, navigation, global providers, route composition
  features/   # action-plan, activities, students, attendance, finance, reports,
              # settings, backup
  domain/     # entities, pure rules, hours, money, academic-year calculations
  data/       # Dexie schema, migrations, repositories, seed/import adapters
  shared/     # reusable UI, validation, formatting, dates, decimal helpers
  pwa/        # service-worker registration, offline status, storage persistence
```

Rules:

- `domain` has no DOM, Lit, Dexie or browser imports. It is pure and unit-tested.
- `data` owns IndexedDB and maps stored rows to domain types.
- `features` owns screens and feature orchestration; it calls repositories and
  domain functions.
- `shared` contains small reusable pieces, not a second domain layer.
- `app` wires routes and shared shell state.
- Existing `src/lib/route.ts`, `src/lib/theme.ts` and `src/pages/*` can remain
  until the corresponding feature is migrated.

## 4. Data architecture

### IndexedDB through Dexie

- One database with explicit schema versions and migrations.
- Tables are typed; repositories expose intention-revealing operations rather
  than raw table access from components.
- All multi-record writes (attendance save, import commit, reversal/replacement,
  restore) run in an IndexedDB transaction.
- Never report "saved" until the transaction commits.
- `localStorage` is limited to non-sensitive UI preferences such as theme. It is
  never used for student, attendance, plan, activity or financial records.

### Suggested tables

The final schema follows `docs/DOMAIN_MODEL.md`. Expected tables:

`academicYears`, `actionPlans`, `activityDefinitions`, `activities`, `sessions`,
`activityAttendance`, `meetings`, `meetingAttendance`, `students`,
`studentEnrollments`, `expenseCategories`, `financialTransactions`,
`fundraiserDetails`, `settings`.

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

Use Zod (or equivalent) at boundaries: forms, Excel import rows, restore files and
any external configuration. Repository methods still enforce domain invariants
because typed calls can still carry invalid combinations.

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

## 5. Domain calculation architecture

All dashboards, registers and exports call the same pure functions in
`src/domain`.

Examples:

- `activityMinutesByType(year, type)`
- `definitionProgress(definition)`
- `studentActivityMinutes(student, year)`
- `studentMeetingMinutes(student, year)`
- `fundingSummary(year, filters)`
- `expenseSummary(year, filters)`
- `fundraiserSummary(mainActivityId)`

No component may contain its own total logic or a hard-coded dashboard number.
Report filters are passed explicitly to the shared functions, and the applied
filters are printed in the output.

## 6. Offline and PWA architecture

### Current implementation

- `vite-plugin-pwa` generates the manifest and a Workbox service worker.
- The full build output is precached: HTML, JS, CSS, fonts, icons, manifest.
- `navigateFallback: /index.html` keeps hash routes working offline.
- Registration uses `registerType: 'prompt'` with a user-visible update snackbar.
- The service worker is skipped in `vite dev`; test with `npm run build` and
  `npm run preview`.
- `scripts/verify-build.mjs` fails if the manifest is not installable, icons are
  wrong, the shell is not precached, or built HTML/CSS/JS references a remote
  origin.
- The bundle-size guard is 2 MiB. Adding large export libraries requires a
  deliberate check and possibly code splitting.

### Runtime data path

- Data reads/writes go to IndexedDB only.
- The app shell and all assets come from the local origin/cache.
- Network status is displayed but is not a gate for reading or writing.
- Exports are generated locally as Blob downloads.
- No background sync, push, remote logging or remote error reporting.
- There is no runtime network request for data.

### Secure context and installation

Service workers and standard PWA installation generally require a secure context
(HTTPS or localhost). The production install path is unresolved because the
officer's phone OS/browser is unknown.

Viable options to discuss with the user:

1. **HTTPS static hosting.** Host only static app files; application data remains
   on-device. Requires explicit approval and a deployment decision. This does not
   send NSS records to the server.
2. **Local wrapper.** A native shell or local packaging option if strict local
   installation is required. Requires explicit approval and adds toolchain/SDK
   requirements.
3. **Localhost development only.** Useful for development, not a phone install
   strategy.

Do not claim that an HTTP LAN URL or `file://` is a reliable install path. Do not
deploy, host, publish or configure any external service without approval.

## 7. UI architecture

- Keep the mobile-first Material 3 shell: top app bar, bottom navigation, safe
  area insets, FAB and a 640 px content column.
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
- PDF and Excel exports consume the same projections as the on-screen report.
- Report headers include configurable school name, NSS unit number, Programme
  Officer name and academic year. PDFs include signature and school-seal spaces.
- PDF layout must be readable on a phone and on paper: repeat table headers,
  avoid clipped columns, use page breaks and totals.
- Excel workbooks use meaningful sheet names, headings, dates, numeric values,
  totals and freeze panes/filters where useful. Do not export screenshots.
- Export positions must state the applied filters.
- Library selection is deferred to M7 after checking bundle size, Unicode
  support, mobile browser download behaviour and maintenance status. Candidates
  to evaluate: ExcelJS-style workbook generation, and a locally bundled PDF
  library with table support (for example pdf-lib or jsPDF + autotable).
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
templates, routing and the manifest. No DOM environment is configured.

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
  installability, precache and no-remote-origin checks.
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

Before M1/M8 installation work, record the answer to:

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
