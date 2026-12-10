# AGENTS.md

## Project

**NSS Officer Desk** is a local-first, offline-first PWA for one NSS Programme
Officer to manage academic-year action plans, activities, students, attendance,
hours, funds, expenses and reports on a phone.

The repository has completed **M8 - Hardening, backup/restore and release**
(`1.0.0`). Stable student identities, year-specific enrolments, validated
`.xlsx`/`.csv` import, subactivity-session attendance, a separate regular-meeting
register, student-wise activity, session and meeting attendance reports, an
incoming/outgoing finance ledger with audit-safe corrections, event funding
categories, editable expense categories, optional fundraiser records, locally
generated PDF/Excel exports and validated local backup/restore are implemented on
top of the academic years and action plans. The blueprint lives in:

- `docs/PRODUCT_REQUIREMENTS.md` - confirmed requirements and acceptance criteria.
- `docs/DOMAIN_MODEL.md` - entities, relationships and calculation rules.
- `docs/ARCHITECTURE.md` - stack, local-first design, offline/PWA constraints.
- `docs/ROADMAP.md` - ordered milestones, branches and release versions.
- `docs/DECISIONS.md` - short ADRs, assumptions and unresolved deployment choices.

Read the relevant blueprint document before changing a feature. Do not invent
NSS rules, prescribed activity targets, demo students, attendance, funds or
completion data.

## Verified current state

- Vite 8 + TypeScript 5.9 (strict, `noUncheckedIndexedAccess`) + Lit 3.
- UI uses `@material/web` 2.5 and locally bundled Roboto / Material Symbols.
- `src/app/app.ts` defines one `<nss-app>` custom element; `src/features/*` pages
  return HTML strings; event handling is delegated from the shell.
- Hash router in `src/app/route.ts`; routes are `#/dashboard`, `#/action-plan`,
  `#/activities`, `#/students`, `#/attendance`, `#/finance`, `#/reports`,
  `#/more` and `#/settings`.
- Module boundaries exist: `src/app`, `src/domain`, `src/data`, `src/shared`,
  `src/features` and `src/pwa`.
- **Dexie 4 + IndexedDB is the data layer** (`src/data/db.ts`). Schema v6 has
  tested v1 -> v2, v2 -> v3, v3 -> v4, v4 -> v5 and v5 -> v6 migrations. Persisted
  domain records are the unit profile, academic years, action plans and plan
  definitions, recorded activities and sessions, student identities and enrolments,
  subactivity attendance, regular meetings and meeting attendance, expense
  categories, financial transactions and fundraiser details. Never put student,
  attendance, action-plan or financial records in `localStorage`; it is only for
  the theme preference.
- `src/data/student-repository.ts` enforces trimmed, case-insensitive enrollment
  uniqueness, one enrolment per student per year, archived-year read-only rules,
  batch completion that preserves history, and an import commit that never
  overwrites an existing student.
- `src/data/attendance-repository.ts` rejects main-activity attendance, keeps
  per-session and per-meeting uniqueness, and separates meeting attendance from
  activity attendance.
- `src/data/backup-repository.ts` reads every domain table in one read transaction,
  validates versioned backup files with Zod plus referential/uniqueness checks,
  and restores with explicit replace or merge semantics in one write transaction.
- `src/domain/finance.ts` keeps money in integer paise, derives statement and
  fundraiser projections and never stores or labels a bank balance;
  `src/data/finance-repository.ts` enforces positive amounts, funding inheritance,
  immutable posted rows and reversal/replacement corrections with an audit trail.
- `src/domain/student-hours.ts` derives per-student activity and meeting minutes
  and builds the three report projections; `src/domain/plan-progress.ts` adds
  eligible linked meetings beside session contributions and keeps session/meeting
  subtotals separate. Reports and the dashboard call these shared functions.
- `src/data/action-plan-repository.ts` enforces prescribed immutability, the
  single-active-year rule, the explicit reopen-with-reason correction flow and
  copy-forward isolation. Do not bypass it from UI code.
- Zod validates settings forms, plan inputs, prescribed imports and IndexedDB rows
  at the boundary. A failed IndexedDB write must be shown as a failure, never a
  success.
- Persistent-storage request, quota display, offline status and update prompt are
  implemented in `src/pwa` and the shell.
- Current tests run in Vitest's `node` environment with `fake-indexeddb` for Dexie
  tests. There is no jsdom/happy-dom setup yet; add one deliberately before
  testing DOM/Lit components. Playwright with installed Chrome covers the browser
  journey.
- `scripts/verify-build.mjs` enforces installability, full precache and **zero
  remote origins** in the production bundle. Keep it passing.
- Release versions come from `package.json` via `__APP_VERSION__` in
  `vite.config.ts`. Use semantic versioning; do not publish packages.
- Node 22.12+ (`.nvmrc`). If `node`/`npm` is not on the shell PATH, activate
  fnm/nvm first; do not change the pinned runtime.

## Commands

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc --noEmit && vite build
npm run preview      # http://localhost:4173; required to test the PWA
npm run typecheck
npm run lint
npm test             # all Vitest suites
npm run test:e2e     # Playwright shell/navigation/persistence/offline journey
npm run verify       # lint + tests + build + production PWA/offline audit
npm run icons        # regenerate PNG icons (needs dev-only sharp)
```

Run one test file:

```bash
npx vitest run tests/settings.test.ts
```

Run `npm run verify` before committing a feature. `npm run build` already runs
`tsc --noEmit`. The PWA service worker is intentionally skipped in dev; test
offline behaviour with `build && preview`.

## Non-negotiable product constraints

- All NSS data stays on the device in IndexedDB. The target data layer is Dexie
  with explicit schema versions and testable migrations.
- No backend, cloud database, accounts, sync, telemetry, analytics or runtime
  data requests. No CDN fonts, scripts, styles or images.
- Service workers require HTTPS or localhost. Do not claim that an HTTP LAN URL
  or `file://` is a reliable install path. Do not deploy, host, add a native
  wrapper or configure a cloud service without explicit user approval.
- No authentication is required; the app is single-user and local-only.
- No stored opening balance and no authoritative running bank balance. Track
  incoming and outgoing transactions only.
- Prescribed NSS activities are read-only system records supplied/imported by
  the officer. Preserve their identity and targets in both UI and data layer.
  Custom activities are editable and must remain visibly distinct.
- Activity hierarchy is exactly two levels. A subactivity cannot have children.
- Parent and child activity sessions both count toward activity-type hours by
  design. Never deduplicate them; label the rule in reports.
- Parent activities have no attendance. Student credit comes only from Present
  status in subactivity sessions and explicitly eligible meeting records.
- Activity hours and per-student activity hours are independent. Never add them
  together or display a combined volunteer-hours total.
- Posted financial transactions are corrected with reversal/adjustment and
  replacement entries, never silently overwritten or hard-deleted.
- Do not seed fake real students, attendance, fund transactions or activity
  completions. Development demo data must be clearly marked and removable.

## Domain and quality rules

- Keep business calculations out of Lit components and page templates. Put pure
  rules in `src/domain` and make dashboards and reports call the same functions.
- Store durations as whole minutes; never accumulate binary floating-point
  hours. Store money as integer paise; never use floating-point rupees.
- Store date-only values (attendance, academic dates) consistently, without
  timezone shifts. Use timestamps only for audit/created/updated fields.
- Centralise date, academic-year, duration and money conversions in shared
  helpers. Validate unknown input (forms, Excel import, backup restore) with Zod
  or an equivalent runtime schema validator.
- Student identity is stable; grade/class/stream and batch status belong to an
  academic-year enrolment so history is not rewritten.
- Update `docs/` and tests on the same branch as the behaviour change. Tests
  must cover double counting, per-session attendance, student-hour derivation,
  year-to-year history, fund-category inheritance and financial reversals.
- Do not log phone numbers, dates of birth, financial details or imported row
  contents. Handle IndexedDB quota, export and restore failures visibly.

## Git discipline

- Inspect `git status`, branches and recent history before any branch change.
- Work on `main` only for exceptional maintenance. Create a branch per milestone
  using the names in `docs/ROADMAP.md` (`feature/<scope>` or `chore/<scope>`).
- Use small Conventional Commits, for example:
  `feat(students): add student register`,
  `test(hours): cover parent and child totals`,
  `fix(attendance): preserve session-specific presence`,
  `docs(architecture): document local-only storage`.
- Never force-push, rewrite shared history, `git reset --hard`, `git clean -fd`
  or mass-delete to recover from a state. Ask before risky operations.
- Never push, deploy, publish or transmit user data without explicit approval.
- Merge locally into `main` only when acceptance criteria pass, tests/typecheck/
  build are green and the working tree is clean.

## Working rule

Build the smallest independently testable milestone. Preserve existing work;
do not rewrite the scaffold wholesale. If the Lit scaffold becomes a real
barrier, record the trade-off in `docs/DECISIONS.md` before replacing it.
