import { expect, test } from '@playwright/test';

const APP_ORIGIN = 'http://127.0.0.1:4173';
const SCHOOL_NAME = 'Government Higher Secondary School';
const UNIT_NUMBER = 'Unit 42';
const OFFICER_NAME = 'A. Programme Officer';

const prescribedImport = {
  version: 1,
  definitions: [
    {
      key: 'orientation-induction',
      name: 'Induction Programme',
      activityType: 'orientation',
      targetHours: 4,
      description: 'Supplied by the programme office',
    },
  ],
};

test('shell loads, action plans persist and the app reopens offline', async ({
  page,
  context,
}) => {
  const remoteRequests: string[] = [];
  const pageErrors: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!/^https?:/i.test(url)) return;
    try {
      if (new URL(url).origin !== APP_ORIGIN) remoteRequests.push(url);
    } catch {
      remoteRequests.push(url);
    }
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });

  await page.goto('/');
  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Home' }),
  ).toBeVisible();
  await expect(page.getByTestId('profile-callout')).toBeVisible();

  const nav = page.locator('.nav-bar');

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="action-plan"]').click();
  await expect(page.getByTestId('action-plan-page')).toBeVisible();
  await expect(
    page.getByText('No academic year exists yet.'),
  ).toBeVisible();

  await page
    .locator('md-outlined-text-field[name="label"] input')
    .fill('2026-27');
  await page
    .locator('md-outlined-text-field[name="startDate"] input')
    .fill('2026-06-01');
  await page
    .locator('md-outlined-text-field[name="endDate"] input')
    .fill('2027-05-31');
  await page.getByTestId('create-year-submit').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Created academic year 2026-27.',
  );
  await expect(page.getByTestId('year-card')).toContainText('2026-27');
  await expect(page.getByTestId('year-card')).toContainText('Active');

  await page
    .locator('md-outlined-text-field[name="orientation"] input')
    .fill('10');
  await page
    .locator('md-outlined-text-field[name="community_service"] input')
    .fill('20');
  await page
    .locator('md-outlined-text-field[name="campus_activities"] input')
    .fill('5');
  await page.getByTestId('save-type-targets').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Plan targets saved.',
  );
  await expect(page.locator('.progress-row__value').first()).toContainText(
    '0 h / 10 h',
  );

  await page.getByTestId('start-add-custom').click();
  await page
    .locator('md-outlined-text-field[name="name"] input')
    .fill('Campus Clean-up');
  await page.locator('select[name="activityType"]').selectOption(
    'community_service',
  );
  await page
    .locator('md-outlined-text-field[name="targetHours"] input')
    .fill('6');
  await page
    .locator('md-outlined-text-field[name="description"] input')
    .fill('Local custom clean-up');
  await page.getByTestId('save-custom-definition').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Custom activity added.',
  );
  await expect(page.getByRole('heading', { name: 'Campus Clean-up' })).toBeVisible();

  await page
    .locator('.disclosure__summary')
    .filter({ hasText: 'Import prescribed definitions' })
    .click();
  await page
    .locator('#prescribed-json')
    .fill(JSON.stringify(prescribedImport, null, 2));
  await page.getByTestId('import-prescribed-submit').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Imported 1 prescribed definition.',
  );
  await expect(page.getByRole('heading', { name: 'Induction Programme' })).toBeVisible();
  await expect(page.getByText('Read-only').first()).toBeVisible();

  await page
    .locator('.disclosure__summary')
    .filter({ hasText: 'Create academic year' })
    .click();
  await page
    .locator('#create-year-form md-outlined-text-field[name="label"] input')
    .fill('2027-28');
  await page
    .locator('#create-year-form md-outlined-text-field[name="startDate"] input')
    .fill('2027-06-01');
  await page
    .locator('#create-year-form md-outlined-text-field[name="endDate"] input')
    .fill('2028-05-31');
  await page.locator('#copy-from-year').selectOption({ index: 1 });
  await page.getByTestId('create-year-submit').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Created academic year 2027-28.',
  );
  await expect(page.getByTestId('year-card')).toContainText('2027-28');
  await expect(page.getByTestId('year-card')).toContainText('Active');
  await expect(page.getByRole('heading', { name: 'Campus Clean-up' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Induction Programme' })).toBeVisible();

  // Creating a year archives the previous one. Archived years stay readable but
  // offer no edit controls until the explicit reopen-with-reason flow.
  await page
    .getByTestId('plan-year-select')
    .selectOption({ label: '2026-27 · archived' });
  await expect(page.getByText('This year is archived')).toBeVisible();
  await expect(page.getByText('Read-only targets')).toBeVisible();
  await expect(page.getByTestId('type-targets-form')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Campus Clean-up' })).toBeVisible();
  await page.getByRole('button', { name: 'Reopen for correction' }).click();
  await expect(page.locator('form[data-plan-form="reopen-year"]')).toBeVisible();
  await expect(
    page.locator('md-outlined-text-field[name="reason"] input'),
  ).toBeVisible();
  await page.locator('[data-plan-action="cancel-reopen-year"]').click();

  await page
    .getByTestId('plan-year-select')
    .selectOption({ label: '2027-28 · active' });
  await expect(page.getByTestId('year-card')).toContainText('2027-28');

  await nav.getByRole('button', { name: 'Activities' }).click();
  await expect(page.getByTestId('activities-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Activities' })).toBeVisible();
  // The activities page lists activities only: sessions never appear in detail here.
  await expect(
    page.getByRole('heading', { name: 'Sessions' }),
  ).toHaveCount(0);
  await expect(page.getByTestId('activity-session-row')).toHaveCount(0);
  await expect(page.getByTestId('start-add-session')).toHaveCount(0);

  await page.getByTestId('start-add-activity').click();
  await expect(
    page.getByRole('heading', { name: 'New activity' }),
  ).toBeVisible();
  await page
    .locator('md-outlined-text-field[name="name"] input')
    .fill('Health Camp');
  await page.locator('select[name="activityType"]').selectOption(
    'community_service',
  );
  await page.getByTestId('save-activity').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Activity recorded. Add its first session.',
  );
  // Creating an activity opens its dedicated edit page, generated from the
  // stored activity, with its (scoped) add-session form already open.
  const activityEditPage = page.getByTestId('activity-edit-page');
  await expect(activityEditPage).toBeVisible();
  await expect(activityEditPage).toContainText('Health Camp');
  await expect(page.getByTestId('activity-row')).toHaveCount(0);

  // The session is added inside this activity. It carries a description and is
  // the unit attendance is marked against.
  const addSessionForm = page.locator('form[data-plan-form="save-session"]');
  await expect(addSessionForm).toBeVisible();
  await expect(page.locator('#session-activity')).toHaveCount(0);
  await addSessionForm
    .locator('md-outlined-text-field[name="sessionDate"] input')
    .fill('2027-09-12');
  await addSessionForm
    .locator('md-outlined-text-field[name="sessionHours"] input')
    .fill('2');
  await addSessionForm
    .locator('md-outlined-text-field[name="sessionDescription"] input')
    .fill('Cleared the canal bank');
  await addSessionForm.getByRole('button', { name: 'Save session' }).click();
  await expect(page.locator('[data-plan-status]')).toContainText('Session saved.');
  // Saving stays inside the activity's edit page, where the session is detailed.
  await expect(activityEditPage).toBeVisible();
  const activitySessionRow = page.getByTestId('activity-session-row');
  await expect(activitySessionRow).toContainText('2 h');
  await expect(activitySessionRow).toContainText('Cleared the canal bank');

  // Back on the activities list the activity shows only a preview: its type and
  // session count — no session detail and no session forms.
  await page.getByTestId('back-to-activities').click();
  await expect(page.getByTestId('activity-list')).toBeVisible();
  const healthCampRow = page
    .getByTestId('activity-row')
    .filter({ hasText: 'Health Camp' });
  await expect(healthCampRow).toBeVisible();
  await expect(healthCampRow.getByTestId('activity-preview')).toContainText(
    'Community Service · 1 session · 2 h',
  );
  await expect(page.getByTestId('activity-session-row')).toHaveCount(0);
  await expect(page.getByText('Cleared the canal bank')).toHaveCount(0);

  // Editing the activity reopens its dedicated page with the session in detail.
  await healthCampRow.getByTestId('open-activity').click();
  await expect(activityEditPage).toBeVisible();
  await expect(page.getByTestId('activity-session-row')).toContainText(
    'Cleared the canal bank',
  );

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="students"]').click();
  await expect(page.getByTestId('students-page')).toBeVisible();
  await expect(page.getByTestId('students-empty')).toBeVisible();
  await page.getByTestId('start-add-student').click();
  const addStudentForm = page.locator(
    'form[data-students-form="add-student"]',
  );
  await addStudentForm
    .locator('md-outlined-text-field[name="enrollmentNumber"] input')
    .fill('NSS-001');
  await addStudentForm
    .locator('md-outlined-text-field[name="name"] input')
    .fill('Anita Example');
  await addStudentForm
    .locator('md-outlined-text-field[name="batchLabel"] input')
    .fill('Plus One');
  await addStudentForm
    .locator('md-outlined-text-field[name="grade"] input')
    .fill('11');
  await page.getByTestId('save-student').click();
  await expect(page.locator('[data-students-status]')).toContainText(
    'Added Anita Example',
  );
  await expect(page.getByTestId('student-card')).toContainText('NSS-001');
  await expect(page.getByTestId('student-card')).toContainText('Plus One');
  // One Edit button per student, plus the per-student report from this menu.
  const studentCard = page.getByTestId('student-card');
  await expect(studentCard.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(1);
  await studentCard.getByRole('button', { name: /report/i }).first().click();
  await expect(page.getByTestId('student-report-panel')).toContainText('Anita Example');
  await expect(page.getByTestId('student-report-panel')).toContainText('Cleared the canal bank');

  // The same enrollment number with different casing is rejected, never merged.
  await page.getByTestId('start-add-student').click();
  const duplicateForm = page.locator('form[data-students-form="add-student"]');
  await duplicateForm
    .locator('md-outlined-text-field[name="enrollmentNumber"] input')
    .fill('nss-001');
  await duplicateForm
    .locator('md-outlined-text-field[name="name"] input')
    .fill('Duplicate Name');
  await duplicateForm
    .locator('md-outlined-text-field[name="batchLabel"] input')
    .fill('Plus One');
  await page.getByTestId('save-student').click();
  await expect(page.locator('[data-students-status]')).toContainText(
    'Enrollment numbers must be unique',
  );
  await expect(page.getByTestId('student-card')).toHaveCount(1);

  await nav.getByRole('button', { name: 'Attendance' }).click();
  await expect(page.getByTestId('attendance-page')).toBeVisible();
  await page
    .getByTestId('attendance-subactivity-select')
    .selectOption({ label: 'Health Camp' });
  await page.getByTestId('attendance-session-select').selectOption({ index: 0 });

  const sessionRow = page
    .getByTestId('attendance-row')
    .filter({ hasText: 'Anita Example' });
  await expect(sessionRow).toBeVisible();
  await sessionRow.getByRole('button', { name: 'Present' }).click();
  await expect(sessionRow.getByTestId('attendance-mark')).toHaveText('Present');

  await page.getByTestId('attendance-tab-meetings').click();
  await expect(page.getByTestId('meetings-empty')).toBeVisible();
  await page.getByTestId('start-add-meeting').click();
  await page
    .locator('md-outlined-text-field[name="meetingDate"] input')
    .fill('2027-09-20');
  await page
    .locator('md-outlined-text-field[name="meetingTitle"] input')
    .fill('Monthly NSS meeting');
  await page
    .locator('md-outlined-text-field[name="durationHours"] input')
    .fill('1');
  await page.getByTestId('save-meeting').click();
  await expect(page.locator('[data-attendance-status]')).toContainText(
    'Meeting recorded.',
  );
  const meetingRow = page
    .getByTestId('meeting-card')
    .getByTestId('attendance-row')
    .filter({ hasText: 'Anita Example' });
  await meetingRow.getByRole('button', { name: 'Present' }).click();
  await expect(meetingRow.getByTestId('attendance-mark')).toHaveText('Present');

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="finance"]').click();
  await expect(page.getByTestId('finance-page')).toBeVisible();
  await expect(page.getByTestId('finance-totals')).toContainText(
    'Total incoming',
  );

  // M7: the annual progress export reads the same shared plan projection as
  // the on-screen dashboard and action-plan totals, then reports the local
  // file as downloaded.
  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="action-plan"]').click();
  const exportBox = page.getByTestId('annual-progress-export');
  await expect(exportBox).toBeVisible();
  await exportBox.getByRole('button', { name: 'Export PDF' }).click();
  await expect(page.getByText(/Downloaded nss-annual-progress/)).toBeVisible({
    timeout: 20_000,
  });

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="reports"]').click();
  await expect(page.getByTestId('reports-page')).toBeVisible();
  await expect(page.getByTestId('reports-current-year')).toContainText('2027-28');
  await page.getByTestId('reports-tab-attendance').click();
  const reportRow = page
    .getByTestId('student-report-row')
    .filter({ hasText: 'Anita Example' });
  await expect(reportRow.getByTestId('student-activity-hours')).toHaveText('2 h');
  // No meeting duration award was ticked, so meeting hours stay zero.
  await expect(reportRow.getByTestId('student-meeting-hours')).toHaveText('0 h');
  await page.getByTestId('reports-tab-sessions').click();
  await expect(page.getByTestId('session-report-row')).toContainText(
    'Health Camp',
  );
  await expect(page.getByTestId('session-report-row')).toContainText(
    'Community Service',
  );
  await expect(page.getByTestId('session-report-row')).toContainText(
    'Cleared the canal bank',
  );
  await page.getByTestId('reports-tab-meetings').click();
  await expect(page.getByTestId('meeting-report-row')).toContainText(
    'Monthly NSS meeting',
  );

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="settings"]').click();
  await expect(page.getByTestId('settings-page')).toBeVisible();

  await page
    .locator('md-outlined-text-field[name="schoolName"] input')
    .fill(SCHOOL_NAME);
  await page
    .locator('md-outlined-text-field[name="nssUnitNumber"] input')
    .fill(UNIT_NUMBER);
  await page
    .locator('md-outlined-text-field[name="programmeOfficerName"] input')
    .fill(OFFICER_NAME);
  await page
    .locator('md-outlined-text-field[name="reportHeaderNote"] input')
    .fill('NSS Annual Report');

  await page.getByTestId('save-settings').click();
  // First-time profile setup advances to Home; it is never asked for again.
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
  await expect(page.getByTestId('profile-callout')).toHaveCount(0);
  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="settings"]').click();
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await expect(
    page.locator('md-outlined-text-field[name="schoolName"] input'),
  ).toHaveValue(SCHOOL_NAME);

  // M8: create a local backup, preview it, cancel safely and merge it back.
  // The merge only adds missing rows, so the saved settings stay unchanged.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Create backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^nss-officer-backup-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  await expect(page.locator('[data-backup-status]')).toContainText(
    'Backup created',
  );

  await page.locator('#backup-file-input').setInputFiles(backupPath!);
  await expect(page.getByTestId('backup-preview')).toBeVisible();
  await expect(page.getByTestId('backup-preview-counts')).toContainText(
    'Students 1',
  );
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('backup-preview')).toHaveCount(0);

  await page.locator('#backup-file-input').setInputFiles(backupPath!);
  await page.getByRole('button', { name: 'Restore with merge' }).click();
  await expect(
    page.getByText('Backup merged on this device. Only missing records were added.'),
  ).toBeVisible();

  const localStorageKeys = await page.evaluate(() => Object.keys(localStorage));
  expect(localStorageKeys.filter((key) => key !== 'nss:theme')).toEqual([]);

  const databases = await page.evaluate(async () =>
    (await indexedDB.databases()).map((database) => database.name),
  );
  expect(databases).toContain('nss-officer-desk');

  await page.reload();
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await expect(
    page.locator('md-outlined-text-field[name="schoolName"] input'),
  ).toHaveValue(SCHOOL_NAME);
  await expect(
    page.locator('md-outlined-text-field[name="nssUnitNumber"] input'),
  ).toHaveValue(UNIT_NUMBER);

  await page.waitForFunction(
    () => navigator.serviceWorker?.controller !== null,
    undefined,
    { timeout: 30_000 },
  );

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await expect(
    page.locator('md-outlined-text-field[name="schoolName"] input'),
  ).toHaveValue(SCHOOL_NAME);

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="action-plan"]').click();
  await expect(page.getByTestId('action-plan-page')).toBeVisible();
  await expect(page.getByTestId('year-card')).toContainText('2027-28');
  await expect(page.getByRole('heading', { name: 'Induction Programme' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campus Clean-up' })).toBeVisible();

  await nav.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
  await expect(page.getByText('Annual plan progress')).toBeVisible();
  await expect(page.getByTestId('last-activity')).toContainText('Health Camp');

  // Student and attendance records survive a reload while offline.
  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="students"]').click();
  await expect(page.getByTestId('student-card')).toContainText('Anita Example');
  await expect(page.getByTestId('student-card')).toContainText('NSS-001');

  await nav.getByRole('button', { name: 'Attendance' }).click();
  await expect(page.getByTestId('attendance-page')).toBeVisible();
  await expect(
    page
      .getByTestId('attendance-row')
      .filter({ hasText: 'Anita Example' })
      .getByTestId('attendance-mark'),
  ).toHaveText('Present');

  await context.setOffline(false);

  expect(remoteRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});
