# Product Requirements - NSS Officer Desk

Status: **Blueprint approved; M8 hardening, backup/restore and release
implemented (`1.0.0`).** All required reports, registers, statements and the
fundraiser report have locally generated PDF and Excel exports. Local backup and
restore with validated replace/merge semantics are implemented; phone
installation remains the only unresolved release check.
Last updated: 2026-12-10.

This document is the product source of truth. Implementation details live in
`docs/ARCHITECTURE.md` and `docs/DOMAIN_MODEL.md`.

## 1. Purpose

Build a mobile-first, offline-first Progressive Web App (PWA) for one National
Service Scheme (NSS) Programme Officer. The officer must be able to maintain an
academic-year action plan and its implementation, including activities,
students, attendance, hours, funds, expenses and exports, on a phone, without a
server, account, network connection or cloud service.

The app must be simple enough for routine school use, accessible, and suitable
for records that can be audited later.

## 2. User and operating model

- One user: the Programme Officer. There is no login, PIN or password gate.
- One device is the system of record. Data is stored locally in IndexedDB.
- No backend, cloud database, server-side account, hosted API, analytics,
  telemetry, tracking, automatic sync or remote file storage.
- No online payment processing.
- No student/group/team assignment. It is not required.
- The app may be installed as a PWA, but installation mechanics depend on the
  phone OS/browser and must not be guessed. See `docs/DECISIONS.md` ADR-011.
- Prescribed NSS activity definitions and targets are **user-supplied
  configuration/imports**. The app must not invent official NSS rules, targets,
  student records or activity completions.

## 3. Academic year and annual action plan

### Requirements

- The plan is organised by **academic year**, not calendar year. Store an
  explicit academic-year label plus start/end dates; do not infer boundaries.
- Support multiple academic years and preserve historical plans, attendance and
  reports. A prior year's records are immutable history unless explicitly
  corrected through an audited flow.
- Allow a new academic-year plan to be created by copying the previous year's
  plan, then editing only permitted/custom entries and entering new targets.
- Each year's plan has exactly three activity types:
  1. Orientation
  2. Community Service
  3. Campus Activities
- Each activity type has its own minimum/target hours for the year.
- Individual prescribed activities may also have their own minimum/target hours.
- Prescribed NSS activity definitions are read-only in the app. The officer
  must not be able to rename, delete, change the type of, or change the
  prescribed definition/target of a locked prescribed activity. Enforce this in
  the UI and in the data/service layer, not only by hiding buttons.
- The officer may create custom activities. Custom activities contribute to the
  total hours for their selected activity type and may be edited. They must be
  visibly distinct from prescribed activities and never silently promoted to
  prescribed status.
- Support decimal activity durations with one consistent precision. Store and
  sum integer units (whole minutes in this design), not binary floating-point
  hours. Display hours clearly, for example `1.5 h`.
- The dashboard must show target, completed and remaining hours:
  - for each activity type; and
  - for each prescribed activity that has a target.
- Completed hours must come from persisted sessions through the shared domain
  calculation functions, never from hard-coded totals or a UI counter.

### Acceptance criteria

- Creating a new year can copy the prior plan without changing prior-year data.
- A prescribed definition cannot be edited/deleted/type-changed through the UI
  or repository API.
- A custom activity can be created and edited, and is labelled as custom.
- Type totals and prescribed-activity totals show target, completed and
  remaining, and reconcile with the activity register.
- Historical years remain selectable and reportable.

## 4. Activities, events and sessions

### Requirements

- A main activity/event may contain multiple subactivities.
- Exactly two levels are allowed: a main activity may have subactivities; a
  subactivity cannot contain another subactivity. Enforce this in UI, validation
  and the database/service layer.
- Each main activity and each subactivity has exactly one activity type:
  Orientation, Community Service or Campus Activities. A main event and its
  subactivities may have different types.
- Both a main activity and each subactivity contribute their own recorded
  duration to the relevant activity-type total. This is **intentional double
  counting**. Example: Mohabath Bazaar as a main activity counts toward its type,
  while ticket distribution and fund collection subactivities each count toward
  their own types.
- Never deduplicate parent and child hours. Reports must label the rule clearly
  so the double-counting behaviour is transparent.
- A main activity and a subactivity may each have multiple dated sessions,
  allowing an event to span several days. Each session has its own date,
  duration and optional notes.
- Attendance is recorded per session. The Activities screen is
  activity-led: a session is a member of its activity, so the Activities
  page only displays all activities — each with a preview of its activity
  type, number of sessions and recorded hours — plus the ability to add an
  activity or open one for editing. Sessions appear in detail, and are
  added and edited, only inside the dedicated edit page for that particular
  activity, which is generated from the stored activity record. Attendance
  is marked on those sessions directly. Legacy subactivity sessions remain
  valid and behave the same way inside their own activity's edit page.
- Student hours are derived from Present attendance at attended sessions
  (any recorded activity) and eligible meeting sessions only.
- A subactivity may have a different set of students for each session.
- Do not add a third hierarchy level.

### Acceptance criteria

- The UI cannot create a child of a subactivity; the service/repository rejects
  it even if the UI is bypassed.
- A main event with differently typed children produces separate type totals.
- Parent and child durations appear separately in the activity register and
  both contribute to plan totals.
- Deleting an activity with sessions follows an explicit confirmation and does
  not leave orphan attendance; historical financial links are protected.

## 5. Hours and attendance

### Two independent measures

Keep these measures separate in the data model, calculations, UI and reports.

1. **Activity hours**: each session's duration is counted once for that
   activity. Sum sessions for each activity, then sum all applicable main
   activities and subactivities by activity type. Parent and child hours both
   count by design.
2. **Per-student activity hours**: for a subactivity session, a student marked
   Present receives that session's full duration; Absent receives zero. Sum
   separately for each student.

Rules:

- Do not calculate or display a combined total volunteer-hours figure.
- Do not multiply or add student hours into action-plan activity-hour totals.
- Use a session-level attendance record with only Present or Absent. No partial
  attendance state is required.
- If students attend different subactivities, calculate credit independently
  for every subactivity session.
- Do not infer attendance at a parent event from attendance at one child.
- Linked meetings may contribute to plan hours only under the explicit meeting
  rules in section 6.

### Acceptance criteria

- Given a main activity session and two child sessions, the type totals include
  all three durations without deduplication.
- A student present at one child session and absent at another receives credit
  for exactly one session.
- Activity totals are unchanged when attendance is edited.
- Student totals change only for the affected session/student.
- Reports label activity hours and per-student hours separately.

## 6. Regular NSS attendance

- Provide a separate register for regular NSS meetings, training sessions and
  gatherings.
- A meeting record has a date, title/description, optional duration and
  Present/Absent per student.
- Meeting attendance must remain distinguishable from action-plan activity
  attendance in reports.
- A meeting may optionally be linked to an action-plan activity/session. Only
  when linked should it contribute to that activity's plan-hour calculation, and
  the contribution must be an explicit, visible choice rather than inferred from
  the link alone. If unlinked, retain it as a meeting attendance record; do not
  silently add its duration to plan totals.
- Student hours from a meeting are included only when an explicit duration is
  recorded and the meeting is configured to award student hours. Make the link,
  plan-contribution choice and award decision visible in the record and report.
- Linking a meeting with a duration is an explicit decision. If the meeting is
  merely the attendance record for an activity session that already has a
  duration, leave it unlinked to avoid unintended duplicate plan hours.

## 7. Students and enrolment

### Student records

Maintain:

- NSS enrollment number (unique)
- Application number
- Name
- Phone number
- School date of birth
- Gender
- Blood type
- Stream
- Grade/class
- NSS enrollment date
- Academic-year/batch association and active/completed status

### Requirements

- Support two consecutive NSS batches (for example Plus One and Plus Two) at the
  same time.
- Keep students and their historical attendance/activity records when they
  finish school or become inactive. Never delete history because they graduate.
- Separate stable student identity/enrollment data from year-specific
  class/grade/stream details. A student's current grade must not rewrite their
  previous year's history.
- Enrollment number must be unique after trimming and case normalisation.
  Validate duplicates and provide useful error messages.
- Provide manual entry and Excel import with:
  - a preview before commit;
  - column mapping or a clear template;
  - duplicate detection; and
  - row-level validation.
- Never silently overwrite a student record during import. Duplicate or
  ambiguous rows must be skipped, surfaced or explicitly resolved.
- Do not implement student group/team assignment.
- No login, PIN or password gate.

### Acceptance criteria

- Two batches can be active in one academic year without sharing a single
  mutable grade field.
- Completing a batch preserves all prior attendance and reports.
- A duplicate enrollment number is rejected with the conflicting record shown.
- Import commits nothing until the officer confirms the preview; the number of
  inserted, skipped and errored rows is reported.
- No import path hard-overwrites an existing record.

## 8. Financial records

### Scope

- Track incoming funds and outgoing funds only.
- Do **not** store an opening balance, maintain a running bank balance, or
  present an inferred bank balance as authoritative.
- No online payment processing.

### Categories

Funding categories are labels/classifications, not separate bank accounts:

- General
- Camp
- Sponsored
- Fundraised

- An activity/event can be assigned only one funding category. A single event
  cannot mix funding categories.
- A subactivity inherits its parent event's category. Prevent inconsistent
  overrides for a child of an assigned parent.
- Unlinked incoming/outgoing transactions may still be classified with one of
  the categories.

Expense categories are configurable. Seed these editable categories:

- Refreshment
- Transportation
- Preparation

The officer may add more expense categories.

### Transaction fields

Required minimum: date, direction, amount and category. For outgoing
transactions, an expense category is also required.

Optional descriptive fields:

- Description
- Fund category
- Linked event/activity where applicable
- Voucher/bill/reference number
- Payee/received-from
- Payment mode
- Notes

Do not make every descriptive field mandatory.

### Integrity

- Maintain an audit trail of financial transactions and material corrections.
- Do not silently overwrite or hard-delete posted financial transactions.
  Correct them with a reversal/adjustment entry and a replacement entry,
  retaining the original and recording reason, date and correction reference.
- Prevent invalid negative amounts. Store money as integer minor units (paise),
  never floating-point rupees.
- Keep financial receipts and expenses distinct. Reports show incoming totals,
  outgoing totals and itemized transactions. Do not call the difference a bank
  balance.

### Acceptance criteria

- A posted transaction cannot be edited or deleted silently.
- A correction leaves an audit-visible original, reversal/adjustment and
  replacement, with reason and date.
- Amounts are stored and totalled as integers.
- An event has one funding category; child records cannot disagree with an
  assigned parent.
- A transaction linked to an assigned event uses that event's category; a
  conflicting category is rejected rather than silently mixed.
- Financial reports never label a computed difference as a bank balance.

## 9. Fundraiser / Mohabath Bazaar reporting

- Support a dedicated fundraiser/event report for events such as Mohabath
  Bazaar, in addition to normal action-plan, activity and finance reports.
- The report brings together the selected main event, its subactivities,
  relevant dates, activity types, activity hours, participant attendance,
  fundraised receipts and linked expenses.
- Provide optional/configurable fundraiser details, for example:
  - coupon/ticket issue quantity;
  - sold quantity;
  - returned-unsold quantity; and
  - collection details.
- Do not make unconfirmed details mandatory or fabricate values. Validate
  arithmetic only when the corresponding optional figures are entered.
- Keep fundraiser-specific income traceable to the financial ledger. Avoid
  entering the same amount twice through separate unlinked totals. Quantity
  details are not a second income ledger; money totals come from linked
  financial transactions.

### Acceptance criteria

- A fundraiser report reconciles activity sessions, attendance, linked receipts
  and linked expenses for the selected event.
- Optional quantity fields may be left blank without blocking the report.
- If issue/sold/returned quantities are all present, the report flags
  impossible combinations; it does not invent missing values.
- Income shown in the fundraiser report is traceable to posted ledger entries.

## 10. Reports and exports

### Required reports

- Annual action-plan progress: target, completed and remaining hours by activity
  type and prescribed/custom activity.
- Activity register: main events, subactivities, sessions, dates, durations and
  types.
- Student-wise activity report: participation, attendance and accumulated
  per-student hours.
- Attendance registers: activity/session-wise and regular-meeting-wise.
- Financial statements: incoming funds, outgoing expenses, fund-category-wise
  totals and itemized transactions.
- Student enrollment register: enrollment number, application number and agreed
  student fields.
- Dedicated fundraiser/Mohabath Bazaar report.

On-screen reports implemented in M5: the student-wise activity report, the
activity/session attendance register and the regular-meeting attendance register.
M6 adds the financial statement and the dedicated fundraiser report. M7 adds the
locally generated PDF and Excel exports of every report, register and statement.

### Simplified reports (current behaviour)

The Reports screen has four fixed reports — **Sessions**, **Attendance**,
**Meetings** and **Finance** — plus a **per-student report** opened from a
student's card on the Students screen. There are no report filters, year
choices, section checkboxes or column/grouping options: every report always
shows the complete record of the current (active) academic year, and finance
exports rebuild the statement from the whole year's ledger even when the
Finance screen is filtered.

- **Sessions report**: one row per recorded session with exactly Date,
  Activity, Activity Type (the owning activity's type), Session (what
  happened in the session, i.e. the session description), Description (the
  owning activity's description) and Hours. Sessions are listed directly;
  the legacy subactivity/main-event breakdown is not shown in reports.
- **Attendance report**: every enrolled student's activity and meeting hours
  with present/absent counts, from the same projections as the dashboard.
- **Student report** (Students screen): one student's sessions and meetings
  with Present/Absent/Unmarked marks and credited hours, exportable as
  Excel/PDF for that student only.
- **Finance report**: the complete current-year statement (totals by funding
  category and itemized entries); the difference is net recorded flow, never
  a bank balance.
- A student card has a **single Edit button** covering identity and the
  current year's enrolment together (saved in one transaction), alongside the
  report button.

### Language and Excel formatting

- Reports and both exports support **English, Malayalam (മലയാളം), or both**
  via a language choice on the Reports screen and student report. Column
  headings (and totals labels) follow the choice in Excel and PDF alike.
  PDF rendering uses jsPDF's built-in Helvetica for ordinary text, which
  cannot encode or shape Malayalam, so Malayalam runs are shaped by the
  browser canvas with the locally bundled Noto Sans Malayalam font and
  embedded as image runs (see ADR-030); if that shaping is unavailable the
  export fails instead of emitting garbled glyphs.
- Excel worksheets contain **only the header row and data rows** (plus a
  totals row where the projection provides one): no school/title headers,
  generated/filter lines or notes. The file name carries the report and year.
  Values stay numeric with real date cells; the header row is frozen.
- PDF output keeps the configurable school name, NSS unit number, Programme
  Officer name and academic year header, repeated table headers, totals and
  signature/school-seal spaces.
- Report totals must derive from the same tested domain calculation functions as
  the dashboard. No hard-coded report totals and no fake success states.

### Acceptance criteria

- Dashboard and every report produce identical totals for the complete
  current year.
- PDF output includes the header fields and signature/seal space.
- Excel output contains only headers and numeric/date data, in the chosen
  language, with no title or notes rows.
- Export failure is shown to the user; a download is not reported as successful
  before the file is produced.

## 11. Local-only, offline and privacy

- All student, attendance, action-plan, activity and financial data stays on the
  device in IndexedDB.
- No backend, cloud DB, server-side accounts, Supabase, Firebase, hosted APIs,
  analytics, telemetry, external tracking, automatic sync or remote file
  storage.
- No runtime network requests for data. No CDN scripts, fonts, images or runtime
  dependencies. Bundle all app assets and libraries locally.
- Use a service worker/PWA app-shell cache so the UI remains available after its
  initial installation/load and can open, read and write records offline.
- Show offline/online status, but never require online status to access or edit
  saved records.
- Do not put student/financial data in `localStorage`. Use IndexedDB and a typed
  repository/service layer. `localStorage` may hold non-sensitive UI preferences
  only.
- Explain browser storage persistence/eviction and backup limitations. Ask for
  persistent storage where the API allows it and handle denial gracefully.
- The app's runtime data path must be local; do not describe it as "fully local"
  if it requires remote data services.
- Service workers and standard PWA installation generally require a secure
  context (HTTPS or localhost). GitHub Pages is the selected static host, served
  under `/NSS-App/`; the deployment workflow builds with that base path. See
  ADR-011.

## 12. Accessibility and mobile UX

- Design for a phone screen first; do not build a desktop-first admin dashboard.
- Use semantic HTML, accessible labels, visible focus states, touch-friendly
  controls and clear validation errors.
- Support keyboard use where relevant.
- Keep navigation simple: a small bottom navigation and task-focused screens.
- Do not rely on colour alone to distinguish prescribed vs custom, present vs
  absent, income vs expense or linked vs unlinked records.
- Confirm bulk deletes, imports, restores and financial reversals.

## 13. Data quality and audit expectations

- TypeScript strict mode; avoid `any`. Validate unknown data at boundaries.
- Centralise date, academic-year, duration and money conversions.
- Use IndexedDB schema migrations and test at least one upgrade path.
- Do not log student phone numbers, dates of birth, financial details or
  imported row contents to the console.
- Store no more personal information than requested.
- Handle IndexedDB quota/storage and export failures. Never tell the user data was
  saved until the transaction commits successfully.
- Keep UI status and reports consistent with persisted data.

## 14. Out of scope for the first release

- Multi-user accounts, roles or authentication.
- Automatic cloud sync, remote backup or cross-device sync.
- Online payments or bank integration.
- Student groups/teams.
- A third activity hierarchy level.
- Partial attendance.
- A stored opening balance or authoritative bank balance.
- Invented NSS targets, prescribed definitions or real sample data.
- Deployment or native wrapping without explicit approval.

## 15. Open questions

1. Which phone OS and browser will be used for the first install?
2. Is an HTTPS static host acceptable (app data remains on-device), or is a local
   wrapper required for strict offline packaging?
3. What exact user-supplied format will provide prescribed NSS activity
   definitions and targets?
4. Which optional fundraiser fields are actually used by the officer?
5. Should backup/restore ship in M8 or later? It is useful but not a hard MVP
   blocker. **Resolved in M8: optional full backup/restore shipped in `1.0.0`.**
