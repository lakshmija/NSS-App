import { expect, test } from '@playwright/test';

const APP_ORIGIN = 'http://127.0.0.1:4173';
const SCHOOL_NAME = 'Government Higher Secondary School';
const UNIT_NUMBER = 'Unit 42';
const OFFICER_NAME = 'A. Programme Officer';

test('shell loads, navigation works, settings persist and the app reopens offline', async ({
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
  await expect(page.getByTestId('placeholder-action-plan')).toBeVisible();
  await expect(page.getByText('Planned · M2')).toBeVisible();

  await nav.getByRole('button', { name: 'Activities' }).click();
  await expect(page.getByTestId('placeholder-activities')).toBeVisible();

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

  await nav.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
  await expect(page.getByText(SCHOOL_NAME)).toBeVisible();

  await context.setOffline(false);

  expect(remoteRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});
