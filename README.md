# NSS Officer Desk

A local-first, offline-first progressive web app for one National Service Scheme
(NSS) Programme Officer. The target product manages an academic-year action plan,
activities, students, attendance, hours, funds, expenses and auditable reports on
a phone.

> **Status: M8 Hardening, backup/restore and release complete (`1.0.0`).**
> The app now has typed IndexedDB/Dexie storage, an editable unit profile,
> academic years, annual action plans with prescribed and custom definitions,
> targets and dashboard progress, a recorded activity register with two-level
> subactivities and dated sessions, stable student identities with year-specific
> enrolments, validated Excel/CSV import, subactivity-session attendance, a
> separate regular-meeting register, student-wise activity, session and meeting
> attendance reports with filters, an incoming/outgoing finance ledger with
> audit-safe corrections, event funding categories, editable expense categories,
> optional fundraiser records, locally generated PDF/Excel exports of every
> report, register and statement, full local backup/restore with validation and
> explicit replace/merge semantics, and an accessibility and error-handling pass
> for the main flows.
> Export a student report by batch/stream and choose optional column groups without
> changing totals.
>
> PDF text uses ASCII-safe `Rs` money and fixed English dates because jsPDF's
> built-in font cannot render the rupee sign or non-Latin names; use the Excel
> export when a name must keep its original script. No export data leaves the
> device. Backup files are versioned JSON snapshots that validate before restore
> and are integrity-checked before anything is written; no backup data leaves the
> device.

## What the finished app will do

- Maintain multiple academic years and annual action plans, including copying a
  prior plan into a new year.
- Protect read-only prescribed NSS activity definitions while allowing editable
  custom activities.
- Record main activities, two-level subactivities and multiple dated sessions.
- Count parent and child activity hours separately (intentional double counting)
  and derive student credit from Present status in subactivity sessions.
- Maintain regular meeting attendance separately from activity attendance.
- Keep two NSS batches/years of student history without deleting graduates.
- Track incoming funds and outgoing expenses in integer paise, with audit-safe
  reversal/replacement corrections and event funding categories.
- Produce PDF and Excel reports, including a dedicated fundraiser report.
- Work offline with all NSS data stored on the device in IndexedDB.

Full requirements: [`docs/PRODUCT_REQUIREMENTS.md`](docs/PRODUCT_REQUIREMENTS.md).
Domain rules: [`docs/DOMAIN_MODEL.md`](docs/DOMAIN_MODEL.md).
Architecture: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
Milestones: [`docs/ROADMAP.md`](docs/ROADMAP.md).
Decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md).
Agent instructions: [`AGENTS.md`](AGENTS.md).

## Current implementation (through M8)

| Concern | Choice |
| --- | --- |
| Build | Vite 8 |
| Language | TypeScript 5.9, strict, `noUncheckedIndexedAccess` |
| UI | Lit 3 + `@material/web` 2.5 (Material 3) |
| Routing | Dependency-free hash router (`#/...`) |
| PWA | `vite-plugin-pwa` + Workbox full-shell precache |
| Persistence | Dexie 4 + IndexedDB, schema version 6 |
| Validation | Zod at form and IndexedDB-row boundaries |
| Unit tests | Vitest + `fake-indexeddb` for Dexie/migration tests |
| Browser test | Playwright (installed Chrome) for shell, navigation, persistence and offline reopen |
| Lint | ESLint + typescript-eslint |
| CI | `npm run verify` |

Implemented in M1:

- Typed `src/domain`, `src/data`, `src/shared`, `src/features`, `src/app` and
  `src/pwa` boundaries.
- Versioned Dexie database with an explicit v1 -> v2 migration and fixture test.
- Editable unit profile: school name, NSS unit number, Programme Officer name and
  an optional report-header note. Saves are reported only after the IndexedDB
  transaction commits.
- Navigation destinations for every module. Primary destinations are on the
  bottom navigation; the rest sit behind **More**.
- Persistent-storage request, quota display and honest denial/unsupported states.
- Visible online/offline shell status, service-worker update prompt and install
  guidance.
- One-time removal of the disposable M0 demo task key from `localStorage`.
- Locally bundled Roboto and Material Symbols; no CDN or remote fonts.
- Installable 192/512 any + maskable icons, Apple touch icon and shortcuts.
- Workbox service worker that precaches the complete app shell and works after
  the network is switched off (production build only).

Implemented in M2:

- Academic years with an explicit user-supplied label and start/end dates. One
  year is active at a time; older years stay readable as archived history.
- One annual action plan per year with integer-minute targets for Orientation,
  Community Service and Campus Activities.
- Decimal-hour input converted once to whole minutes; display stays in hours.
- Prescribed plan definitions imported from JSON supplied by the programme office.
  They are read-only and re-importing an existing key never changes it.
- Custom plan definitions that are editable and visibly labelled custom, with an
  optional individual target.
- Copy-forward creates independent plan and definition records and never mutates
  the source year.
- Archived years are read-only until the officer explicitly reopens one with a
  stored correction reason.
- Dashboard and action-plan progress come from one shared domain calculator. Completed
  hours are derived from recorded activity sessions; the calculator counts parent and
  child sessions without deduplication.

- Dexie schema v3 with a tested v2 -> v3 migration.

## Implemented in M3:

- Recorded activities: main events and two-level subactivities with one activity
  type per activity and mixed types allowed between parent and child.
- Dated sessions per activity, stored as whole minutes; multi-day events use
  multiple sessions.
- Activity-hour contributions count parent and child sessions separately, with the
  intentional double-counting rule kept in the shared domain calculator.
- Activity archive/delete guards, prescribed-activity immutability and the
  subactivity depth limit enforced in the repository.
- Dexie schema v4 with a tested v3 -> v4 migration.
- Dashboard and action-plan totals reconcile through the shared activity
  contribution calculator.

## Implemented in M4:

- Stable student identities kept separate from year-specific enrolments. Grade,
  stream, batch label, status and dates live in the enrolment, so a later year
  never rewrites earlier history.
- Two consecutive batches can be active at once. Completing a batch changes only
  enrolment status and preserves the student, attendance and all history.
- Enrollment numbers are unique after trimming and ignoring letter case, with a
  clear conflict message instead of a merge or overwrite.
- Manual student entry plus `.xlsx`/`.csv` import with column mapping, a headers-only
  CSV template, row-level validation, duplicate detection, preview counts and an
  explicit commit. Import never changes an existing student.
- Present/Absent attendance for subactivity sessions only, unique per student per
  session. Main activities cannot carry attendance, and attendance never changes
  activity hours.
- A separate regular-meeting register with meeting attendance, an optional activity
  or session link, and explicit plan-contribution and student-hour flags. Meeting
  attendance is never mixed with activity attendance.
- Student and attendance registers with archived-year read-only handling.
- Dexie schema v5 with a tested v4 -> v5 migration.

## Implemented in M5:

- Per-student activity hours derived only from Present attendance at subactivity
  sessions. Absent earns zero, there is no partial state, and main-activity
  attendance can never become student credit.
- Per-student meeting hours only when the meeting records a duration and has the
  explicit student-hour award flag.
- Activity hours, meeting hours and plan/activity hours are displayed as separate
  measures; the app never produces a combined volunteer-hours total.
- Student-wise activity report, activity/session attendance report and
  meeting-wise attendance report, all computed through the shared
  `src/domain/student-hours.ts` projections.
- Filters for academic year, date range, activity type, main event, student and
  stream, with the applied filters stated above every report.
- Linked meetings contribute to plan progress beside activity sessions
  (`buildMeetingContributions`), and the dashboard keeps session and meeting
  subtotals visible.
- No Dexie schema change is required for M5.

## Implemented in M6:

- Incoming and outgoing financial transactions stored as positive integer paise;
  zero and negative transaction amounts are rejected. No opening, running or
  authoritative bank balance is stored or displayed.
- Fixed funding categories (General, Camp, Sponsored, Fundraised) with one
  category per main event; subactivities inherit it and cannot conflict.
- Seeded editable expense categories (Refreshment, Transportation, Preparation)
  with stable ids, rename and deactivate support.
- Required date, direction, amount and funding category; expense category for
  outgoing entries. Description, reference, counterparty, payment mode, notes and
  event link remain optional.
- Posted rows are never silently edited or deleted. Corrections post a reversal and
  a replacement with a reason, correction date and reference, retaining the
  original for audit.
- Financial statement with incoming, outgoing, funding-category totals and
  itemized entries. The difference is labelled net recorded flow, never a bank
  balance.
- Optional per-main-event fundraiser details and a dedicated fundraiser report
  whose income comes only from linked ledger rows, never from a free-text
  collection note.
- Dexie schema v6 with a tested v5 -> v6 migration that adds the finance tables,
  seeds expense categories and assigns existing activities a null funding
  category.

## Implemented in M7:

- Locally bundled **jsPDF + jsPDF-AutoTable** (PDF) and **write-excel-file**
  (`.xlsx`). No CDN, remote font, export service or network request.
- Exports for annual progress, activity register, student-wise activity, session
  attendance, meeting attendance, student register, financial statement and
  fundraiser report.
- Every export is built from the same page views and domain projections used on
  screen, so printed totals match the visible totals.
- Headers repeat school name, NSS unit number, Programme Officer, academic year,
  generation date and applied filters.
- PDFs repeat table headers, switch to landscape for wide tables, break pages
  with totals, add page footers and reserve signature/school-seal space.
- Excel workbooks use meaningful sheet names, headings, real numeric and date
  cells, formatted rupee values, totals rows, column widths and sticky headers.
- Student-report exports support grouping by batch/stream and optional column
  groups; totals still cover every filtered student.
- Failures in generation or download are shown as visible errors; a failed export
  never reports success.
- `tests/exports.test.ts` verifies totals parity, sheet sanitization, numeric
  cells and real PDF/XLSX blobs. The 2 MiB bundle budget and zero-remote-origin
  audit still pass.

## Implemented in M8:

- Optional full backup/restore: a versioned JSON snapshot of every domain table
  plus the database schema version, produced by reading the local IndexedDB
  database.
- Backup files are validated with the runtime schema before they are accepted,
  integrity-checked for dangling references, and restored through an explicit
  replace-or-merge choice. Replace rewrites the local tables; merge writes only
  records missing on the device, so existing records are never overwritten.
- Backup generation and restore failures are surfaced as visible errors; nothing
  is ever reported as success before the local operation resolves.
- Accessibility pass over the main flows: labelled controls, focus visibility,
  keyboard-operable actions, touch-friendly targets, contrast tokens, reduced
  motion support and screen-reader announcements for status and errors.
- Full regression suite with the existing migration, calculator and export
  coverage still passing.

## Implemented after M8 (event-led sessions)

- The Events page lists events only, each with a preview of its activity
  type, number of sessions and recorded hours. Opening an event shows a
  dedicated edit page generated from its stored record — the only place its
  sessions appear in detail and the only place sessions are added or edited
  (scoped to that event, with no activity picker). See ADR-029.

## Requirements

- Node **22.12+** (see `.nvmrc`).
- npm (the lockfile is `package-lock.json`).
- Chrome or Edge installed for the Playwright browser test. No Playwright browser
  download is required because the test uses the installed Chrome channel.

If `node`/`npm` is not on your shell PATH, activate fnm/nvm first.

## Development commands

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc --noEmit && vite build
npm run preview      # http://localhost:4173; required to test the PWA
npm run typecheck
npm run lint
npm test             # Vitest unit/integration suites
npm run test:e2e     # Playwright shell/navigation/persistence/offline test
npm run verify       # lint + tests + build + production PWA/offline audit
npm run icons        # regenerate PNG icons (dev-only sharp dependency)
```

`npm run verify` is the release gate. It checks the manifest, icon sizes, service
worker precache, mobile meta tags, the bundle-size guard and that built HTML/CSS/JS
contains **zero remote origins**.

Run one unit test file:

```bash
npx vitest run tests/settings.test.ts
```

Vitest runs in the `node` environment. Dexie tests use `fake-indexeddb`. A DOM
environment (jsdom or happy-dom) has not been added because component tests are
not introduced yet; the browser journey is covered by Playwright instead.

## Testing the PWA locally

1. `npm run build && npm run preview`
2. Open `http://localhost:4173` in Chrome or Edge.
3. Install from the address bar (headless browsers do not emit
   `beforeinstallprompt`).
4. In DevTools -> Application, check Manifest, Service Workers and Cache Storage.
5. Stop the preview server and reload: the cached shell should still open.

The service worker is intentionally skipped in `vite dev` to avoid stale caches.
The Playwright test automates the equivalent production check: first load,
navigation, settings persistence across reload, then an offline reload with the
network disabled.

## Local data and privacy model

- **All NSS data lives in IndexedDB on the device.** `localStorage` is only for
  non-sensitive UI preferences such as theme. The old demo task key is removed.
- No backend, cloud database, accounts, sync, analytics, telemetry, remote logging
  or runtime data requests.
- No CDN scripts, fonts, styles or images. Everything is bundled locally.
- The app requests persistent storage where supported and explains browser
  eviction/backup limitations. There is no cloud copy.
- No login is required. Device and browser-profile access is the security
  boundary; anyone with the unlocked device/browser profile can read the records.
- The unit profile stores school name, unit number, officer name and an optional
  report note. Student, attendance and financial records live in IndexedDB; the
  unit profile is part of every backup snapshot.

Do not deploy, host, publish or add a native wrapper without explicit approval.
Hosting static app files is not the same as sending application data to a server,
but the deployment choice still needs the user's decision.

## Installation on a phone

PWA service workers require a **secure context**: HTTPS or localhost. The chosen
static hosting method is **GitHub Pages**, with app files at

`https://<github-user>.github.io/NSS-App/`

Only the static app files are hosted; NSS records remain on the phone in
IndexedDB.

### Deploy with GitHub Pages

A deployment workflow is included at `.github/workflows/pages.yml`. It builds
with `GITHUB_PAGES_BASE=/NSS-App/`, runs the full verification gate and uploads
`dist/` through GitHub Actions.

1. Commit and push the `main` branch.
2. In the GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab and run **Deploy GitHub Pages**, or push another
   commit to `main`.
5. Open `https://<github-user>.github.io/NSS-App/` on the phone and install it:
   - Android Chrome: menu → **Install app** / **Add to Home screen**.
   - iPhone Safari: Share → **Add to Home Screen**.

To reproduce the Pages build locally:

```powershell
$env:GITHUB_PAGES_BASE='/NSS-App/'
npm run build
npm run preview
# open http://localhost:4173/NSS-App/
```

Without `GITHUB_PAGES_BASE`, local development and preview use the root path
`http://localhost:4173/`.

### Other installation options

1. **Local/native wrapper** if strict local packaging is required. This needs
   approval and extra toolchain/SDK setup.
2. **Localhost** for development only, not as the phone install strategy.

An HTTP LAN URL or a `file://` copy is **not** a reliable install path. Do not
assume either one works. See
[`docs/DECISIONS.md`](docs/DECISIONS.md#adr-011---pwa-installation-and-hosting-are-unresolved).

The production shell was verified on localhost and with the GitHub Pages base
path using Playwright and installed Chrome. Real phone installation must still be
checked on the officer's phone.

## Backup and restore

Backup is implemented and released with `1.0.0`. A backup is a versioned JSON
snapshot of all IndexedDB domain tables plus the database schema version:

- create a backup from the Settings → Backup and restore section; it downloads
  `nss-officer-backup-<date>.json`;
- choose a backup file to preview it; the file is validated and integrity-checked
  before it can be restored;
- confirm with **Restore with replace** (rewrite the local records) or **Restore
  with merge** (write only records missing on this device);
- cancel at any point before confirmation; the local data is untouched.

Manual backup is the recovery path for browser storage eviction, device loss or
profile reset. No automatic sync or cloud backup is in scope.

## Project layout

```text
index.html                 # app shell, mobile meta tags, boot screen
pwa.config.ts              # manifest + Workbox configuration
vite.config.ts             # Vite + PWA plugin + version injection
playwright.config.ts       # installed-Chrome browser journey
eslint.config.js           # flat ESLint + typescript-eslint config
.github/workflows/         # CI and GitHub Pages deployment
public/                    # theme bootstrap, icons, favicon, robots
scripts/
  generate-icons.mjs       # SVG -> PNG icon pipeline
  verify-build.mjs         # production PWA/offline audit
src/
  app/                     # <nss-app> shell, navigation, hash route table
  data/                    # Dexie schema, migrations, repositories, Zod schemas
  domain/                  # pure domain types and rules
  features/                # dashboard, action-plan, activities, students, attendance, reports, finance, exports, settings, more
  pwa/                     # service-worker registration and storage status
  shared/                  # icons, theme, formatting and escaping helpers
  styles/                  # M3 tokens + app CSS
  main.ts                  # component/style imports and PWA registration
tests/                     # Vitest suites + Playwright e2e journey
docs/                      # product, domain, architecture, roadmap, ADRs
```

## Quality and Git rules

- TypeScript strict mode; validate unknown input at boundaries.
- Keep domain calculations out of components and page templates.
- Store durations as integer minutes and money as integer paise.
- Update docs and tests on the same branch as behaviour changes.
- One branch per milestone (`feature/<scope>` or `chore/<scope>`); use
  Conventional Commits.
- Run `npm run verify` before merging. Keep `main` stable.
- Never force-push, rewrite history, deploy or publish without approval.

## Next milestone

M8 is complete and released locally as `1.0.0`. The remaining release step is to
push `main`, enable GitHub Pages with the GitHub Actions source, install from
`https://<github-user>.github.io/NSS-App/` and verify the installed app on the
officer's phone.

Versioning follows semantic versioning. M1 is `0.2.0`, M2 is `0.3.0`, M3 is
`0.4.0`, M4 is `0.5.0`, M5 is `0.6.0`, M6 is `0.7.0`, M7 is `0.8.0`, and M8 is
`1.0.0`.
