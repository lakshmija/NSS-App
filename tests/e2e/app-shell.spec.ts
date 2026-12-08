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
    page.getByRole('heading', { name: 'Your NSS records, on your device' }),
  ).toBeVisible();
  await expect(page.getByTestId('profile-callout')).toBeVisible();

  const nav = page.locator('.nav-bar');

  await nav.getByRole('button', { name: 'Plan' }).click();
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
  await expect(
    page.getByRole('heading', { name: 'Activities' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Activity register' }),
  ).toBeVisible();

  await page.getByTestId('start-add-activity').click();
  await expect(
    page.getByRole('heading', { name: 'Record activity' }),
  ).toBeVisible();
  await page
    .locator('md-outlined-text-field[name="name"] input')
    .fill('Health Camp');
  await page.locator('select[name="activityType"]').selectOption(
    'community_service',
  );
  await page.getByTestId('save-activity').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Activity recorded.',
  );
  await expect(page.getByTestId('activity-card')).toBeVisible();
  await expect(page.getByTestId('activity-card')).toContainText('Health Camp');

  await nav.getByRole('button', { name: 'Students' }).click();
  await expect(page.getByTestId('placeholder-students')).toBeVisible();

  await nav.getByRole('button', { name: 'More' }).click();
  await expect(page.getByTestId('more-page')).toBeVisible();
  await page.locator('.link-list__item[data-route="attendance"]').click();
  await expect(page.getByTestId('placeholder-attendance')).toBeVisible();

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="finance"]').click();
  await expect(page.getByTestId('placeholder-finance')).toBeVisible();

  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="reports"]').click();
  await expect(page.getByTestId('placeholder-reports')).toBeVisible();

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
  await expect(page.locator('[data-settings-status]')).toHaveText(
    'Saved on this device.',
  );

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

  await expect(page.getByTestId('status-label')).toContainText(
    /ready offline/i,
    { timeout: 30_000 },
  );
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
  await expect(page.getByTestId('status-label')).toContainText('Offline');

  await nav.getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByTestId('action-plan-page')).toBeVisible();
  await expect(page.getByTestId('year-card')).toContainText('2027-28');
  await expect(page.getByRole('heading', { name: 'Induction Programme' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campus Clean-up' })).toBeVisible();

  await nav.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
  await expect(page.getByText(SCHOOL_NAME)).toBeVisible();
  await expect(page.getByText('Annual plan progress')).toBeVisible();

  await context.setOffline(false);

  expect(remoteRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});
