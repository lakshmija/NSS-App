# Architecture Decision Records - NSS Officer Desk

Status: **Blueprint.** These ADRs record current decisions, assumptions and open
choices. Add a new ADR rather than silently changing an accepted one.

Format: context, decision, consequences, status.

---

## ADR-001 - Keep the existing Lit/Material 3 scaffold

**Context:** The recommended default for a new project was Vite + React +
TypeScript. The repository already contains a working Vite 8 + TypeScript 5.9 +
Lit 3 + `@material/web` scaffold with strict checking, tests, CI and a verified
offline PWA build.

**Decision:** Keep the existing scaffold. Add the domain, data and shared layers
around it. Do not rewrite in React for its own sake.

**Consequences:** UI work uses Lit custom elements and small HTML render
functions. A framework change requires a new ADR and a migration plan. The demo
task feature is not the domain storage pattern.

**Status:** Accepted.

---

## ADR-002 - Use IndexedDB through Dexie for all domain data

**Context:** Student, attendance, plan, activity and financial records need
transactions, indexes, schema migrations and substantially more space than
`localStorage`.

**Decision:** Use Dexie as the typed IndexedDB wrapper. Use explicit schema
versions and test migrations. `localStorage` is only for non-sensitive UI
preferences such as theme.

**Consequences:** The demo task store must not be extended into the domain. All
multi-record writes run in transactions and success is reported only after
commit.

**Status:** Accepted. Implemented in M1 (`0.2.0`).

---

## ADR-003 - Integer minutes, integer paise and date-only strings

**Context:** Binary floating-point accumulation causes incorrect hours and money
totals. Timezone parsing can shift attendance dates.

**Decision:**

- Durations are whole minutes; decimal-hour input is normalized once.
- Money is integer paise; rupee input is parsed once.
- Attendance, session, meeting and academic dates are `YYYY-MM-DD` date-only
  strings.
- Audit timestamps are separate ISO-8601 instants.

**Consequences:** All arithmetic is integer arithmetic. Conversion and display
helpers live in one shared module. No feature may store float rupees or float
hours.

**Status:** Accepted.

---

## ADR-004 - Split stable student identity from yearly enrolment

**Context:** A student's grade/stream changes between Plus One and Plus Two, but
past attendance and reports must not change.

**Decision:** `Student` holds stable identity fields. `StudentEnrollment` holds
academic year, batch, grade, stream and status.

**Consequences:** Current grade never rewrites history. Completing a batch changes
the enrolment status, not the student or historical records.

**Status:** Accepted.

---

## ADR-005 - Prescribed activities are user-supplied, read-only records

**Context:** Prescribed NSS definitions and targets are controlled externally. The
app must not invent official rules or targets, but must protect prescribed
records from editing.

**Decision:** Prescribed `ActivityDefinition` records are supplied by the officer
through configuration/import and are read-only in UI and repository. Custom
definitions are editable and labelled. The import format was defined in M2
(ADR-021).

**Consequences:** No prescribed target or definition is hard-coded into the app.
Tests must prove that prescribed records cannot be renamed, deleted, retyped or
retargeted. The app may ship an empty prescribed list until the officer supplies
one.

**Status:** Accepted; import format defined in M2 (ADR-021).

---

## ADR-006 - Parent and child activity hours are intentionally double-counted

**Context:** A main event and its subactivities each have their own type and
duration. The officer needs both the event-level and subactivity-level effort.

**Decision:** Count main activity sessions and subactivity sessions separately in
activity-type totals. Never deduplicate parent and child hours. Label the rule in
reports.

**Consequences:** The same event can contribute to multiple activity types through
its children. Reports must explain the counting rule so totals are auditable.

**Status:** Accepted.

---

## ADR-007 - Keep activity hours, student activity hours and meeting hours separate

**Context:** Mixing event effort with student attendance credit would overstate
both and break the audit meaning of the plan.

**Decision:** Activity/plan hours come from sessions (plus explicit linked meeting
contributions). Per-student activity hours come only from Present subactivity
attendance. Meeting student hours come only from present meeting attendance with
an explicit duration and award flag. Never display one combined volunteer total.

**Consequences:** Separate calculators, separate report sections and explicit
labels. Editing attendance never changes activity totals.

**Status:** Accepted.

---

## ADR-008 - One funding category per main event; children inherit

**Context:** Funding categories are classifications, not bank accounts. Mixing
categories inside one event would make reports ambiguous.

**Decision:** Store one funding category on a main activity. Subactivities inherit
it and cannot override an assigned parent. Unlinked transactions may still carry
a category.

**Consequences:** A transaction linked to a child resolves the parent category.
Validation rejects conflicting child overrides. The four categories are fixed for
v1; changing that needs a new ADR.

**Status:** Accepted.

---

## ADR-009 - Do not store or present an account balance

**Context:** The officer needs incoming/outgoing tracking, not a bank
reconciliation system. A stored opening balance or inferred running balance would
be presented as authoritative without bank data.

**Decision:** Store transactions only. Reports show incoming totals, outgoing
totals, category totals and itemized entries. A difference may be shown only as a
derived "net recorded flow", never as a bank balance.

**Consequences:** No opening-balance onboarding, no balance field, no
reconciliation claim.

**Status:** Accepted.

---

## ADR-010 - Correct posted finance with reversal plus replacement

**Context:** Silent edits or hard deletes destroy auditability.

**Decision:** A posted transaction is never silently overwritten or hard-deleted.
Post an opposite-direction reversal entry with a positive amount referencing the
original, then post a replacement entry. Record reason, correction date and
reference. No negative amounts are stored. "Corrected" is derived from the
reversal reference; the original row is unchanged.

**Consequences:** All ledger rows, including reversals, are included in totals so
the corrected set nets correctly. An audit view shows the full trail. A normal
view may group a corrected pair only with a clear label and must not change
totals.

**Status:** Accepted.

---

## ADR-011 - PWA installation and hosting are unresolved

**Context:** Service workers and standard PWA installation generally require
HTTPS or localhost. The officer's phone OS/browser and acceptable install method
are unknown. An HTTP LAN URL or `file://` path is not a reliable install strategy.

**Decision:** Do not guess, deploy, host, publish or add a native wrapper. Ask for
the phone OS/browser and present options:

1. HTTPS static hosting with explicit approval (static files only; data remains
   on-device).
2. A local/native wrapper if strict local packaging is required (requires
   approval and extra toolchain).
3. Localhost for development only.

**Consequences:** The app remains buildable and testable locally. Installation
verification is part of M8 and depends on the user's answer. M1 verified the
production shell and offline reload on localhost with Playwright; that is not
proof of a phone installation.

**Status:** Hosting method selected: GitHub Pages static hosting under the
`/NSS-App/` base path. The deployment workflow, base-path manifest and
service-worker fallback are implemented and verified locally. Nothing has been
pushed or deployed from this workspace; on-device installation remains pending
until the user pushes `main` and enables Pages.

---

## ADR-012 - Dashboards and reports share domain calculations

**Context:** Separate reporting code would drift from the dashboard and produce
unauditable totals.

**Decision:** All totals come from pure functions in `src/domain`. Reports and
dashboards pass explicit filters into those functions.

**Consequences:** Tests can verify one calculation source. Components cannot
contain ad-hoc totals. Applied filters must appear in exports.

**Status:** Accepted.

---

## ADR-013 - Keep hash routing

**Context:** The app must work from a static build and offline without server
rewrites.

**Decision:** Keep the existing `#/...` hash router unless a concrete limitation
appears.

**Consequences:** Deep links work from static hosting and cached navigation.
Feature routes are added to the central route table.

**Status:** Accepted.

---

## ADR-014 - Backup is a versioned, validated full snapshot

**Context:** Manual backup is useful but not a hard MVP blocker. A bad restore
must not silently destroy data.

**Decision:** If implemented, export a versioned JSON file containing all
IndexedDB tables plus metadata/app schema version. Validate shape and referential
integrity before restore, show a preview with counts, and require an explicit
choice between replace and merge. Never silently overwrite.

**Consequences:** Restore is a deliberate, confirmed operation. Backup is not a
substitute for automatic sync, which is out of scope. Backup/restore shipped in
M8 with the versioned format below; changing the file shape requires a new
format version.

**Status:** Accepted and implemented in M8 (`1.0.0`).

---

## ADR-015 - Export library selection is deferred to M7

**Context:** PDF and Excel support must work offline, support Unicode and mobile
downloads, remain maintained and fit the bundle budget.

**Decision:** Do not add export libraries in M0-M6. In M7 evaluate maintained,
locally bundled options (for example an ExcelJS-style workbook writer and a PDF
library with table support such as pdf-lib or jsPDF + autotable), then record the
choice in a new ADR.

**Consequences:** No speculative dependency. `npm run verify` must still report
zero remote origins and keep the bundle within a documented size budget after the
choice.

**Status:** Superseded by ADR-026.

---

## ADR-016 - No authentication in the first release

**Context:** One officer uses one phone; no login/PIN gate is required.

**Decision:** Do not build accounts, roles, PIN or password gates. Treat device
and browser-profile access as the security boundary.

**Consequences:** Anyone with the unlocked device/browser profile can read data.
Document this in the privacy guidance and rely on device security plus manual
backup. A future login needs a new ADR.

**Status:** Accepted.

---

## ADR-017 - No fake real-world seed data

**Context:** Demo students, attendance, funds or completions could be mistaken for
real records and corrupt reports.

**Decision:** Do not seed fake real students, attendance, fund transactions or
activity completions. If development demo data is needed, mark it unmistakably
and provide a one-step removal path.

**Consequences:** Tests use fixtures, not production seed data. An empty first run
is valid and expected.

**Status:** Accepted.

---

## ADR-018 - Semantic versioning for local releases

**Context:** The project needs clear milestone releases without publishing to a
package registry.

**Decision:** Use semantic versioning in `package.json`; `0.x` while incomplete,
`1.0.0` after M8 acceptance. Tags/releases are local unless the user approves
otherwise.

**Consequences:** `__APP_VERSION__` and the settings screen expose the version.
Milestone versions are listed in `docs/ROADMAP.md`.

**Status:** Accepted.

---

## ADR-019 - Meeting plan contribution must be explicit

**Context:** A meeting can be linked to an activity/session, but silently adding
its duration could duplicate an existing session's plan hours.

**Decision:** A meeting contributes to plan hours only when it is linked, has a
duration and `contributesToPlan` is explicitly true. Student hours require a
duration and `awardsStudentHours = true`. The UI and reports show both flags.

**Consequences:** Linking alone cannot silently change plan totals. If a meeting
is merely attendance for an existing session, leave it unlinked or set
`contributesToPlan = false`.

**Status:** Accepted.

---

## ADR-020 - M1 stores the unit profile in IndexedDB and keeps theme in localStorage

**Context:** M1 needs an editable unit profile (school name, NSS unit number,
Programme Officer name, report-header note) and a theme preference. The theme
must be applied synchronously before first paint, while the unit profile is
domain data that belongs with future NSS records.

**Decision:**

- Store the unit profile in Dexie/IndexedDB (`settings` table) and validate rows
  with Zod on read and write.
- Keep only the theme preference in `localStorage`, because the boot script must
  read it before the app module loads.
- Ship database schema v2 with a `meta` table and an explicit v1 -> v2 upgrade;
  test the migration with fixture data.
- Remove the disposable M0 demo task key (`nss:tasks`) on first load.
- Report a settings save only after the IndexedDB transaction resolves; surface
  validation and write failures visibly.

**Consequences:** `localStorage` stays limited to non-sensitive UI preference.
Future domain tables must bump the Dexie version and add a tested migration.
Settings are not synced and remain in the device/browser profile.

**Status:** Accepted and implemented in M1 (`0.2.0`).

---

## ADR-021 - M2 defines the prescribed import format and the archived-year correction flow

**Context:** M2 needs to import externally supplied prescribed activity
definitions without inventing targets, protect those records from later editing,
and keep prior academic years as auditable history while still allowing an
occasional correction.

**Decision:**

- Prescribed definitions arrive as UTF-8 JSON
  `{ "version": 1, "definitions": [{ "key", "name", "activityType", "targetHours"?, "description"? }] }`.
  `key` is a stable user-supplied identifier; `targetHours` is decimal hours and
  is converted to whole minutes. Unknown fields, duplicate case-insensitive keys
  and invalid values reject the whole import.
- Import only inserts missing keys. Existing keys are skipped and never updated,
  so re-importing cannot rename, retype or retarget a prescribed record.
  Imports run in one IndexedDB transaction; validation failures write nothing.
- Prescribed definitions are locked (`locked = true`) in both UI and repository.
  Custom definitions are unlocked and visibly labelled custom.
- Academic years have `active` or `archived` status. Exactly one year is active;
  creating a year, or reopening an archived year, archives the previously active
  year with `archivedAt`. Archived years remain readable but the repository
  rejects year edits, target edits, custom-definition edits/deletes and imports
  with `archived-year`.
- The explicit correction flow is: choose the archived year, record a
  `correctionReason` (1-300 characters), then reopen it. Reopening makes it the
  active year and archives the year that was active. `correctedAt` records when
  the flow last ran.
- Copying a plan reads the source plan and definitions, then creates new
  year/plan/definition IDs and timestamps with `copiedFromPlanId` pointing at the
  source. Source records are never written.

**Consequences:** The officer can import an official list repeatedly without
losing local history, and cannot silently rewrite prescribed definitions or a
closed year. Corrections are explicit and carry a stored reason instead of
mutating history invisibly. M3 must add equivalent guards before deleting a
custom definition that has linked activities or attendance.

**Status:** Accepted and implemented in M2 (`0.3.0`).

---

## ADR-022 - M3 stores recorded activities and sessions in IndexedDB schema v4

**Context:** M3 adds a durable, transactional record of main activities,
two-level subactivities and dated sessions, and needs an upgrade path from the
M2 schema v3 for existing officer devices.

**Decision:**

- Add Dexie schema v4 with `activities` and `activitySessions` tables.
- Activities carry `source` (`prescribed` | `custom`), nullable `definitionId`,
  `parentActivityId`, `activityType`, `status` and an optional `targetMinutes`.
- Sessions store the owning `activityId`, a date-only `date` and whole-minute
  `minutes`.
- The v3 -> v4 upgrade is additive and tested with fixture data.

**Consequences:** Officer data written under schema v3 is preserved; recorded
activities start empty on upgrade and are written through the activity repository.
Parent and child sessions both count toward activity hours; no deduplication
happens (see ADR-006).

**Status:** Accepted and implemented in M3 (`0.4.0`).

---

## ADR-023 - M4 stores students, enrolments, attendance and meetings in schema v5

**Context:** M4 needs stable student identities across years, two consecutive
batches, per-session attendance, a separate regular-meeting register and an
import flow that never overwrites existing students. Officer devices already hold
schema v4 data.

**Decision:**

- Add Dexie schema v5 with `students`, `studentEnrollments`, `activityAttendance`,
  `meetings` and `meetingAttendance`; the v4 -> v5 upgrade is additive and tested.
- `students` is unique on `normalizedEnrollmentNumber` (trimmed, upper-cased).
  Grade, stream, batch label and status live in `studentEnrollments`, unique per
  `(studentId, academicYearId)`.
- `activityAttendance` is unique per `(sessionId, studentId)` and only accepts a
  session whose activity is a subactivity in an active year. `meetingAttendance`
  is a separate table unique per `(meetingId, studentId)`.
- Import preview is a pure domain function. The repository commit re-checks
  uniqueness inside one transaction and skips existing or duplicate rows rather
  than updating them. The CSV template contains headers only.
- `.xlsx` files are read with the locally bundled `read-excel-file`; `.csv` uses
  an in-repo parser. Neither sends data off the device.
- Archived academic years reject student-enrolment and attendance writes; student
  identity remains readable.

**Consequences:** Existing v4 activity data is preserved and the new tables start
empty. Two batches can be active at once without rewriting earlier enrolments.
Main-activity attendance is impossible at the repository boundary, and deleting a
meeting or session removes only its own attendance.

**Status:** Accepted and implemented in M4 (`0.5.0`).

---

## ADR-024 - M5 derives student hours and reports from pure projections without a schema change

**Context:** M5 must report per-student activity hours, session attendance and
meeting attendance with filters, while keeping activity-plan totals, activity
hours, meeting hours and per-student hours strictly separate. All the source rows
already exist in schema v5.

**Decision:**

- Add `src/domain/student-hours.ts` containing the per-student derivations and
  the three report projections (`buildStudentHoursReport`,
  `buildSessionAttendanceReport`, `buildMeetingAttendanceReport`) plus
  `describeReportFilters` for the applied-filter statement.
- Student activity credit comes only from Present attendance at subactivity
  sessions. Main-activity attendance is ignored even if a stray row exists.
  Meeting minutes require `durationMinutes` and `awardsStudentHours === true`.
- Extend `src/domain/plan-progress.ts` with `buildMeetingContributions` and
  `buildPlanContributions`; `PlanProgress` exposes session and meeting subtotals
  separately. Attendance rows never affect plan totals.
- Keep `CURRENT_SCHEMA_VERSION = 5`. Reports are read-only projections over
  existing tables; no migration or new index is needed.
- Replace the reports placeholder with a real controller and page; filters are
  held in the controller and the applied set is rendered above every report.

**Consequences:** No data migration was required for M5. CSV/PDF export remains
for M7. M6 later implemented the fundraiser report and finance statements and
removed the finance placeholder.

**Status:** Accepted and implemented in M5 (`0.6.0`).

---

## ADR-025 - M6 stores finance in schema v6 as an append-only ledger

**Context:** M6 needs incoming/outgoing transactions, editable expense categories,
one funding category per main event and optional fundraiser details without
introducing a stored or authoritative account balance.

**Decision:**

- Add `expenseCategories`, `financialTransactions` and `fundraiserDetails` in
  Dexie schema v6 and add a nullable `fundingCategory` to recorded activities.
  The v5 -> v6 upgrade assigns existing activities `null` and seeds the three
  editable expense categories without overwriting stored rows.
- Store every amount as a positive integer number of paise. Direction carries the
  sign; zero and negative transaction amounts are rejected.
- Keep posted rows immutable. `postCorrection` writes an opposite-direction
  reversal and a replacement in one IndexedDB transaction, retaining the original
  and recording the reason, correction date and reference on both correction rows.
- Resolve a transaction's funding category against the linked main event or
  subactivity. A subactivity stores no category of its own and a mismatched
  category is rejected.
- Derive statement and fundraiser totals in `src/domain/finance.ts`. Fundraiser
  income comes only from linked ledger rows; coupon quantities and a free-text
  collection figure are descriptive and never become a second income source.
- Remove the finance placeholder rather than leaving unreachable demo copy.

**Consequences:** Finance data requires a migration and new repository guards.
M7 later implemented the PDF/Excel exports of statements and fundraiser reports.

**Status:** Accepted and implemented in M6 (`0.7.0`).

---

## ADR-026 - M7 exports use jsPDF/AutoTable and write-excel-file

**Context:** M7 needs offline PDF and Excel output on a phone, numeric
spreadsheet cells, repeated PDF table headers, no remote code or fonts, and a
bundle that still passes the verified PWA audit.

**Decision:** Use `jspdf` 4 with `jspdf-autotable` 5 for PDF and
`write-excel-file` 4 for `.xlsx`, all bundled locally by Vite. A pure document
model (`src/features/exports/export-document.ts`) is built from the same domain
projections as the screens; the renderers only format that model. The total
`dist` budget stays at 2 MiB (the M7 build is about 1.8 MiB). PDF uses jsPDF's
built-in Helvetica and ASCII-safe `Rs`/`DD MMM YYYY` text so glyphs cannot be
silently dropped; Excel keeps Unicode text and real numeric/date cells.
`scripts/verify-build.mjs` allowlists only exact inert XML-namespace and licence
strings embedded in the bundled libraries, and still fails on any other remote
URL.

**Consequences:** No CDN, font fetch, template or network request is introduced.
PDF cannot render Malayalam or other non-Latin student names with the built-in
font; Excel preserves full Unicode, and the PDF limitation is documented for the
officer. Adding a Unicode TTF or raising the bundle budget needs a deliberate
size review and a new ADR.

**Status:** Accepted and implemented in M7 (`0.8.0`).

---

## ADR-027 - M8 backup is a validated versioned JSON snapshot restored by replace or merge

**Context:** M8 needs a manual recovery path for browser eviction, device loss or
profile reset without introducing cloud sync. A restore must never partially
write a file or silently overwrite the officer's records.

**Decision:**

- Keep backup as a plain versioned JSON file (`app`, `version`, `exportedAt`,
  `schemaVersion`, `tables`). It contains every domain table and no network or
  opaque binary payload.
- Validate the whole file with the same strict Zod schemas used for stored rows,
  then run pure integrity checks (references, duplicate ids, unique keys, one
  active year, depth and attendance rules). A newer database `schemaVersion` is
  rejected until the app is updated.
- Read the snapshot inside one IndexedDB read transaction so a concurrent write
  cannot produce a mixed backup.
- Require an explicit **replace** or **merge** confirmation after a preview with
  per-table counts. Cancel clears the preview without writing. Replace clears and
  rewrites tables; merge writes only rows whose primary key is absent. Both run in
  one write transaction, so any failure rolls back and is shown as a failure.
- Reload every feature controller after a successful restore so no screen shows
  stale data.

**Consequences:** The backup format is not a live sync format. Changing the table
shape requires bumping `BACKUP_FORMAT_VERSION` and documenting the migration path.
A backup row with a unique-key conflict in merge mode aborts the whole restore
instead of discarding existing local records; the officer can use replace
deliberately if they want the file's version.

**Status:** Accepted and implemented in M8 (`1.0.0`).

---

## ADR-028 - Session-led workflow: sessions are the attendance and finance unit

**Context:** Officer feedback after `1.0.0` found the activity/subactivity
hierarchy, repeated profile prompts, busy Home page and documentation-heavy
screens harder to use on a phone than the job requires. The officer's target
flow is: one-time setup (profile, action plan, students), then Home shows plan
progress, the last activity, and a new-activity action; activities are used
through their dated sessions; finance is recorded from the session/activity
itself; reports come from the More menu as one combined Excel workbook with
individual PDFs.

**Decision:**

- Keep the two-level data model and all existing records. The Activities
  screen is flat and session-led: new activities are created without a parent,
  sessions carry a description (`description` on `ActivitySession`, schema v7),
  and the sessions list is the working record. Legacy subactivities keep
  working and are listed the same way; an activity whose parent was removed
  stays visible and editable/deletable in the flat lists and exports.
- Sessions of any recorded activity can carry attendance. Present marks on
  root-activity sessions now count toward per-student activity hours and the
  session attendance report (superseding the subactivity-only rule in
  ADR-024). Parent and child session sums still both count toward plan totals.
- Finance gains an optional `sessionId` link (schema v7). A session may carry
  at most one incoming fund-raised entry and any number of expenses; the
  repository rejects mismatched/duplicate links. A session with recorded
  money cannot be hard-deleted, mirroring the activity rule.
- Navigation: Home, Activities, Attendance, More. Action Plan, Students,
  Finance, Reports and Settings live behind More. Home shows only plan
  progress, the last recorded activity (add session / add expense or fund)
  and add-activity. Setup steps appear on Home only until
  profile/plan/students exist; the first successful profile save advances to
  Home and later profile edits stay in Settings.
- Only one editor (activity, session or activity-finance) can be open at a
  time in the Activities controller. On-screen explanatory paragraphs and
  field helper texts were removed; labels, values, empty states and errors
  remain.
- Reports are template-driven: the officer picks sections in Reports (behind
  More) and exports one combined Excel workbook (overview front sheet with
  progress, sessions register with descriptions, funds and expenses sheets
  with activity and expense type, month-wise finance, per-student and
  per-student-by-type attendance, per-session attendance). Individual
  sections and tabs are available as separate PDFs.

**Consequences:** Schema v7 is additive (`description` defaults to empty,
`sessionId` defaults to `null`), so existing databases migrate in place.
Older backups remain restorable; session-linked rows are integrity-checked
on restore. ADR-024's eligibility sentence is superseded by this ADR.

**Status:** Accepted and implemented after `1.0.0` (session-led redesign).
The screen-layout part of this ADR is superseded by ADR-029; its data rules
(session descriptions, session-linked finance, attendance eligibility) stand.

---

## ADR-029 - Activity-led workflow: sessions live inside their activity's edit page

**Context:** Officer feedback after the session-led redesign (ADR-028) found
that the Activities screen presented one flat register of every session with
a page-level "add session" form and an activity picker. Officers think in
activities: a session is a member of an activity, and session work should
happen while looking at that activity, not by picking one from a detached
list.

**Decision:**

- The Activities page (route `#/activities`) only displays all activities
  for the selected academic year, each with a preview of its activity type,
  number of sessions and total recorded hours, plus add-activity and
  open-for-edit actions. It never renders individual session dates,
  descriptions or session add/edit forms.
- Opening an activity shows a dedicated edit page for that one activity,
  generated from its stored record: the prefilled activity form (or a
  read-only summary for archived records/years), that activity's money form,
  and its sessions in detail. Sessions of other activities never appear
  there.
- Adding and editing sessions happens only inside the activity's edit page.
  The add-session form has no activity picker; the owning activity is fixed
  by the open page. Saving an activity or a session stays on the edit page;
  "Back to activities" returns to the preview list. Dashboard
  add/edit-session shortcuts open the owning activity's edit page.
- No domain or schema change: `ActivitySession.activityId` already models
  membership, exports still read all sessions from the shared view, and
  ADR-028's session finance/attendance rules are unchanged.

**Consequences:** One extra navigation step (list -> activity -> session) in
exchange for sessions always being seen and edited in their activity's
context. Archived years keep a read-only version of the same page so
history stays inspectable without offering write controls.

**Status:** Accepted and implemented after `1.0.0` on
`feature/activity-led-sessions`; supersedes the screen-layout decision in
ADR-028.

---

## ADR-030 - Malayalam PDF exports are canvas-shaped, and PDF headings follow the report language

**Context:** ADR-026 documented that PDF could not render Malayalam with
jsPDF's built-in Helvetica, so PDF headings stayed English and non-Latin
names (school, officer, students, activities) were garbled if present. The
officer reports Malayalam PDF export as still broken. Embedding a Unicode
TTF alone does not fix it: verified experimentally, jsPDF maps code points
directly to glyphs with no complex-script shaping, so conjuncts split and
pre-base vowel signs land after their consonant.

**Decision:**

- PDF column headings and totals labels follow the chosen report language
  (`columnLabel`), exactly as Excel already did.
- Runs containing characters Helvetica/WinAnsi cannot encode are shaped by
  the browser canvas (which applies Malayalam shaping) using the locally
  bundled `@fontsource/noto-sans-malayalam` 400/700 subsets — the same
  webfont stack the on-screen UI now uses — and embedded into the
  jsPDF/AutoTable layout as transparent ~288 dpi image runs. In table cells
  AutoTable's own drawing is skipped entirely (`willDrawCell` returns
  false) and the cell rect plus shaped runs are drawn at AutoTable's
  computed text position; repainting over its Helvetica text instead left
  garbled glyphs peeking out at cell borders. Other text remains selectable
  vector Helvetica.
- If a document needs shaping but no browser canvas or Malayalam font is
  available, rendering throws and the shell shows the export failure; it
  never emits garbled glyphs or a fake success.
- Money (`Rs`) and date (`DD MMM YYYY`) formatting are unchanged in both
  formats, and the 2 MiB `dist` budget from ADR-026 is unchanged: the two
  font subsets add ~114 KiB of precache and the build stays within budget.

**Consequences:** Malayalam runs in a PDF are images, not selectable/searchable
text (English text remains selectable), and Malayalam PDFs are somewhat
larger. Excel behaviour is unchanged apart from totals labels now following
the chosen language there too.

**Status:** Accepted and implemented after `1.0.0` on
`fix/malayalam-pdf-export`; supersedes the PDF limitation in ADR-026 (its
library and bundle-budget decisions stand).

---

## Assumptions to validate with the officer

1. Academic-year labels and start/end dates are supplied, not inferred from a
   calendar year.
2. One action plan per academic year is sufficient.
3. Each actual activity/subactivity may optionally link to one plan definition;
   unlinked session hours still count toward the activity-type total.
4. Two concurrent batches can be represented by year/batch enrolment rows; no
   group/team assignment is needed.
5. The four funding categories are sufficient for v1.
6. The three seeded expense categories are sufficient as a starting set and may
   be extended.
7. The officer will provide prescribed activity definitions and targets in a
   format agreed during M2. **Resolved in M2: the JSON format in ADR-021.**
8. Manual backup/restore can ship after the core records and reports if needed.

## Unresolved choices

- Phone OS/browser and the first installation method (ADR-011).
- Final PDF/Excel libraries and bundle budget: **resolved in M7 by ADR-026.**
- Backup/restore replace-vs-merge UX and whether it is required for 1.0.0:
  **resolved in M8 by ADR-027; optional backup/restore shipped in `1.0.0`.**
- Whether the current demo task feature is removed in M1 or kept as a clearly
  marked development extra. **Resolved in M1: removed, legacy key cleaned up.**
