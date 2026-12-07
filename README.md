# NSS

A fully local, offline-first progressive web app scaffold built with
**Google Material Design 3** for mobile.

No backend, no accounts, no CDN, no Google Fonts, no telemetry. Every byte the
installed app needs — JavaScript, styles, Roboto, Material Symbols, icons and
the web app manifest — is bundled into the build and precached by a Workbox
service worker.

## Stack

| Concern              | Choice                                                        |
| -------------------- | ------------------------------------------------------------- |
| Build                | [Vite](https://vite.dev) 8                                     |
| Language             | TypeScript 5.9 (strict)                                        |
| UI components        | [`@material/web`](https://github.com/material-components/material-web) 2.5 — Google's official Material 3 web components |
| Design system        | Material Design 3 baseline tokens (light + dark), Roboto, Material Symbols |
| PWA                  | [`vite-plugin-pwa`](https://vite-pwa-org.netlify.app) + Workbox `generateSW` |
| Persistence          | `localStorage` only                                            |
| Tests                | Vitest (unit + build verification)                             |

## Quick start

Requirements: **Node 22.12+** (see `.nvmrc`).

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build and local preview:

```bash
npm run build
npm run preview    # http://localhost:4173
```

Other scripts:

```bash
npm test           # 27 unit tests (manifest, tasks, theme, router, templates)
npm run typecheck  # tsc --noEmit
npm run verify     # tests + build + production-output/PWA verification
npm run icons      # regenerate PNG icons from the generated Material mark
```

`npm run verify` is the one to run before shipping. It fails if the manifest is
not linked, an icon is missing or the wrong size, the service worker does not
precache the shell and fonts, or any HTML/CSS/JS references a remote origin.

## Why "completely local"?

- **No runtime network dependency.** `scripts/verify-build.mjs` scans the built
  HTML, CSS and JS for remote origins and reports `0 remote references`.
- **Self-hosted type.** Roboto comes from `@fontsource/roboto`; icons come from
  `@material-symbols/svg-400` and are inlined as SVG. There is no
  `fonts.googleapis.com` or icon-font request.
- **Everything is precached.** The generated Workbox worker precaches the app
  shell, CSS, JS, fonts, icons, manifest and `theme-init.js` (19 unique cache
  entries in the current build), with `navigateFallback: /index.html`.
- **Local state only.** Tasks and the theme choice are stored in `localStorage`;
  there is no sync, API call, analytics or remote storage.
- **Installable.** Standalone display, maskable + regular 192/512 icons, Apple
  touch icon, shortcuts, theme colour and safe-area handling for notched phones.

## Material Design 3

The app uses the official `@material/web` components (`md-filled-button`,
`md-text-button`, `md-outlined-button`, `md-icon-button`, `md-fab`,
`md-checkbox`, `md-radio`, `md-outlined-text-field`) plus hand-built M3 surfaces
(navigation bar, top app bar, cards, chips, snackbar, dialog) driven by system
tokens.

`src/styles/tokens.css` contains the complete baseline M3 colour roles,
typescale, shape, elevation, motion and state tokens for both light and dark
schemes. Theme selection is `system | light | dark`, persisted locally, with a
synchronous `public/theme-init.js` bootstrap so there is no flash of the wrong
theme.

## Project layout

```
.
├── index.html                  # App shell, mobile meta tags, boot screen
├── pwa.config.ts               # Manifest + Workbox configuration
├── vite.config.ts              # Vite + PWA plugin + version injection
├── public/
│   ├── theme-init.js           # Pre-paint theme bootstrap (classic script)
│   ├── favicon.svg
│   ├── favicon-32.png
│   ├── apple-touch-icon.png
│   ├── icons/                  # 192/512 any + maskable PNGs
│   └── robots.txt
├── scripts/
│   ├── generate-icons.mjs      # SVG → PNG icon pipeline (sharp)
│   └── verify-build.mjs        # Production PWA/offline audit
├── src/
│   ├── main.ts                 # Component + style imports, PWA registration
│   ├── app.ts                  # <nss-app> shell, routing, actions, snackbar
│   ├── icons.ts                # Inlined Material Symbols
│   ├── lib/                    # theme, tasks, route, format, html, pwa
│   ├── pages/                  # home, tasks, settings templates
│   └── styles/                 # tokens.css + app.css
└── tests/                      # Vitest suites
```

## Features in the scaffold

- Mobile-first M3 shell with top app bar, bottom navigation bar, safe-area
  insets, FAB and responsive 640 px column.
- Three routes (`#/home`, `#/tasks`, `#/settings`) implemented with a dependency
  free hash router that survives reloads and static hosting.
- Task CRUD persisted locally, with escaped rendering and a native `<dialog>`
  confirmation for destructive actions.
- Theme selection (system/light/dark) and a quick toggle in the app bar.
- Install prompt handling (`beforeinstallprompt` / `appinstalled`), iOS install
  guidance, standalone detection.
- Service-worker update snackbar (`registerType: 'prompt'`, manual registration)
  and offline-ready status.
- Accessible semantics: landmarks, `aria-current`, focus management on route
  change, labelled icon buttons, reduced-motion support.

## Testing the PWA

1. `npm run build && npm run preview`
2. Open `http://localhost:4173` in Chrome/Edge and install from the address bar
   (headless browsers do not emit `beforeinstallprompt`).
3. DevTools → Application:
   - **Manifest**: name, standalone display, four icons, shortcuts.
   - **Service Workers**: `sw.js` activated and controlling the page.
   - **Cache Storage**: `workbox-precache-v2-*` with 19 entries.
4. Stop the preview server, reload the tab: the app still boots from cache. This
   is exercised in the verification notes below.
5. Lighthouse → installability/accessibility checks. (Automated CI runs
   `npm run verify`; it is not a browser Lighthouse run.)

## Customising

- **Colours / type scale:** edit `src/styles/tokens.css`, or generate a new M3
  theme with [Material Theme Builder](https://material-foundation.github.io/material-theme-builder/)
  and paste the exported `--md-sys-color-*` roles into the light/dark blocks.
- **Identity:** update `name`, `short_name`, `start_url`, theme colours and
  shortcuts in `pwa.config.ts`, and the copy in `index.html`.
- **Icons:** edit the mark in `scripts/generate-icons.mjs`, run `npm run icons`
  (requires the dev-only `sharp` dependency), then `npm run verify`.
- **Data:** replace `src/lib/tasks.ts` with IndexedDB for larger local datasets;
  keep the same store interface and the app stays offline-first.

## Deploying

The build is a plain static site in `dist/`. Any static host works (GitHub
Pages, Netlify, Cloudflare Pages, an object store, or a local web server).

If you deploy under a sub-path, set Vite's `base` and update `start_url`, `scope`
and icon paths in `pwa.config.ts` so the service-worker scope still matches.
Serve over HTTPS (or localhost) — service workers require a secure context.

## Verified locally

```
npm run verify
  ✓ 27 unit tests
  ✓ tsc --noEmit
  ✓ vite build (19 unique precache entries, ~371 KiB)
  ✓ manifest linked and installable
  ✓ all 4 manifest icons match declared sizes
  ✓ service worker precaches every asset (19 files)
  ✓ 0 remote origins in built HTML/CSS/JS
```

Offline reload was also checked by stopping `vite preview` and reloading the
installed page: navigation was served by the active service worker with no
console errors.
