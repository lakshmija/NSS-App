# NSS Officer Desk

A local-first, offline-first progressive web app for one National Service Scheme
(NSS) Programme Officer. The target product manages an academic-year action plan,
activities, students, attendance, hours, funds, expenses and auditable reports on
a phone.

> **Status: blueprint + UI/PWA scaffold. No domain feature is implemented yet.**
> The repository contains a verified Material 3 PWA shell and a demo task list.
> The task list is scaffold behaviour, **not** the NSS data model. Do not enter
> real student, attendance or financial records into it.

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

## Current scaffold

The existing shell is deliberately being reused rather than rewritten.

| Concern | Choice |
| --- | --- |
| Build | Vite 8 |
| Language | TypeScript 5.9, strict |
| UI | Lit 3 + `@material/web` 2.5 (Material 3) |
| Routing | Dependency-free hash router (`#/...`) |
| PWA | `vite-plugin-pwa` + Workbox precache |
| Current persistence | Demo tasks in `localStorage` only |
| Target persistence | Dexie + IndexedDB for all NSS data |
| Tests | Vitest; no domain suites yet |
| CI | `npm run verify` |

The scaffold already provides:

- A mobile-first Material 3 shell with top app bar, bottom navigation, safe-area
  handling and a 640 px content column.
- Locally bundled Roboto and Material Symbols; no CDN or remote fonts.
- Installable 192/512 any + maskable icons, Apple touch icon and shortcuts.
- A Workbox service worker that precaches the complete app shell and works after
  the network is switched off (production build only).
- Offline/online status, update prompt, install prompt and iOS install guidance.
- Demo task CRUD, theme selection and local storage usage display.

## Requirements

- Node **22.12+** (see `.nvmrc`).
- npm (the lockfile is `package-lock.json`).

If `node`/`npm` is not on your shell PATH, activate fnm/nvm first.

## Development commands

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc --noEmit && vite build
npm run preview      # http://localhost:4173; required to test the PWA
npm run typecheck
npm test             # all Vitest suites
npm run verify       # tests + build + production PWA/offline audit
npm run icons        # regenerate PNG icons (dev-only sharp dependency)
```

`npm run verify` is the release gate. It checks the manifest, icon sizes, service
worker precache, mobile meta tags, the bundle-size guard and that built HTML/CSS/JS
contains **zero remote origins**.

Run one test file:

```bash
npx vitest run tests/tasks.test.ts
```

Current tests run in Vitest's `node` environment. A DOM environment (jsdom or
happy-dom) must be added before component/DOM tests.

## Testing the PWA locally

1. `npm run build && npm run preview`
2. Open `http://localhost:4173` in Chrome or Edge.
3. Install from the address bar (headless browsers do not emit
   `beforeinstallprompt`).
4. In DevTools -> Application, check Manifest, Service Workers and Cache Storage.
5. Stop the preview server and reload: the cached shell should still open.

The service worker is intentionally skipped in `vite dev` to avoid stale caches.

## Local data and privacy model

- **Target:** all NSS data lives in IndexedDB on the device. `localStorage` is
  only for non-sensitive UI preferences such as theme.
- **Current scaffold:** only demo tasks use `localStorage`. They are not suitable
  for real records.
- No backend, cloud database, accounts, sync, analytics, telemetry, remote logging
  or runtime data requests.
- No CDN scripts, fonts, styles or images. Everything is bundled locally.
- Exports will be generated locally as file downloads.
- The app will request persistent storage where supported and explain browser
  eviction/backup limitations. There is no cloud copy.
- No login is required. Device and browser-profile access is the security
  boundary; anyone with the unlocked device/browser profile can read the records.

Do not deploy, host, publish or add a native wrapper without explicit approval.
Hosting static app files is not the same as sending application data to a server,
but the deployment choice still needs the user's decision.

## Installation on a phone

PWA service workers require a **secure context**: HTTPS or localhost. The first
install method is unresolved until the officer's phone OS/browser is known.

Viable options:

1. **HTTPS static hosting** with approval. Only the static app files are hosted;
   NSS records remain on the device.
2. **A local/native wrapper** if strict local packaging is required. This needs
   approval and extra toolchain/SDK setup.
3. **Localhost** for development only, not as the phone install strategy.

An HTTP LAN URL or a `file://` copy is **not** a reliable install path. Do not
assume either one works. See
[`docs/DECISIONS.md`](docs/DECISIONS.md#adr-011---pwa-installation-and-hosting-are-unresolved).

Once installed, the app shell should open and local records should remain
readable and editable with the network off.

## Backup and restore

Backup is planned but **not implemented**. The intended design is a versioned
JSON snapshot of all IndexedDB tables plus metadata:

- validate the file before writing;
- show a preview with record counts;
- require explicit replace/merge choice and confirmation;
- never silently overwrite existing data.

Manual backup is the recovery path for browser storage eviction, device loss or
profile reset. No automatic sync or cloud backup is in scope. Backup/restore is
useful but not a hard MVP blocker; see
[`docs/ROADMAP.md`](docs/ROADMAP.md) (M8).

## Project layout

```text
index.html                 # app shell, mobile meta tags, boot screen
pwa.config.ts              # manifest + Workbox configuration
vite.config.ts             # Vite + PWA plugin + version injection
public/                    # theme bootstrap, icons, favicon, robots
scripts/
  generate-icons.mjs       # SVG -> PNG icon pipeline
  verify-build.mjs         # production PWA/offline audit
src/
  app.ts                   # <nss-app> shell, routing, actions, snackbar
  main.ts                  # component/style imports and PWA registration
  icons.ts                 # inlined Material Symbols
  lib/                     # theme, demo tasks, route, format, html, pwa
  pages/                   # home, tasks, settings templates
  styles/                  # M3 tokens + app CSS
tests/                     # current Vitest suites
docs/                      # product, domain, architecture, roadmap, ADRs
```

Target module boundaries are `src/app`, `src/features`, `src/domain`,
`src/data`, `src/shared` and `src/pwa`. They will be introduced gradually; no
big-bang rewrite is planned.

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

After the M0 blueprint is merged, start **M1 - App foundation, local data and PWA
shell** on `feature/m1-app-foundation`: replace demo persistence with Dexie /
IndexedDB, add the real navigation shell and unit settings, request persistent
storage, and keep the offline PWA and no-remote-origin verification green.

Versioning follows semantic versioning. The scaffold is `0.1.0`; M1 targets
`0.2.0`, and `1.0.0` is reserved for the M8 release after phone installation is
verified.
