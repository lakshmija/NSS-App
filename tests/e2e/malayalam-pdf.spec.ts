import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Malayalam PDF export: with Malayalam selected, the sessions PDF must carry
// properly shaped Malayalam headings and data. jsPDF's Helvetica cannot
// encode Malayalam, so those runs are canvas-shaped images in the PDF; this
// test exports a real PDF in Chromium and checks the image XObjects exist.
test('Malayalam sessions PDF export embeds shaped Malayalam text', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await expect(page.getByTestId('app-shell')).toBeVisible();
  const nav = page.locator('.nav-bar');

  // Minimal year + plan so activities can be recorded.
  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="action-plan"]').click();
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

  // A Malayalam-named activity with a Malayalam session description.
  await nav.getByRole('button', { name: 'Activities' }).click();
  await page.getByTestId('start-add-activity').click();
  await page
    .locator('md-outlined-text-field[name="name"] input')
    .fill('ആരോഗ്യ ക്യാമ്പ്');
  await page.locator('select[name="activityType"]').selectOption(
    'community_service',
  );
  await page.getByTestId('save-activity').click();
  await expect(page.locator('[data-plan-status]')).toContainText(
    'Activity recorded. Add its first session.',
  );
  const addSessionForm = page.locator('form[data-plan-form="save-session"]');
  await addSessionForm
    .locator('md-outlined-text-field[name="sessionDate"] input')
    .fill('2026-09-12');
  await addSessionForm
    .locator('md-outlined-text-field[name="sessionHours"] input')
    .fill('2');
  await addSessionForm
    .locator('md-outlined-text-field[name="sessionDescription"] input')
    .fill('കനാൽ തീരം വൃത്തിയാക്കി');
  await addSessionForm.getByRole('button', { name: 'Save session' }).click();
  await expect(page.locator('[data-plan-status]')).toContainText('Session saved.');

  // Malayalam unit identity, so the PDF header itself is Malayalam.
  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="settings"]').click();
  await page
    .locator('md-outlined-text-field[name="schoolName"] input')
    .fill('ഗവ. ഹയർ സെക്കൻഡറി സ്കൂൾ');
  await page
    .locator('md-outlined-text-field[name="nssUnitNumber"] input')
    .fill('Unit 42');
  await page
    .locator('md-outlined-text-field[name="programmeOfficerName"] input')
    .fill('അധ്യാപകൻ');
  await page.getByTestId('save-settings').click();

  // Reports in Malayalam, then export the sessions PDF.
  await nav.getByRole('button', { name: 'More' }).click();
  await page.locator('.link-list__item[data-route="reports"]').click();
  await expect(page.getByTestId('reports-page')).toBeVisible();
  await page.getByTestId('report-language').selectOption('ml');
  await page.getByTestId('reports-tab-sessions').click();
  await expect(page.getByTestId('session-report-row')).toContainText(
    'ആരോഗ്യ ക്യാമ്പ്',
  );

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('report-export-pdf').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('nss-sessions');
  const pdfPath = testInfo.outputPath('malayalam-sessions.pdf');
  await download.saveAs(pdfPath);
  await expect(page.getByText(/could not be generated/)).toHaveCount(0);

  const bytes = readFileSync(pdfPath);
  expect(bytes.length).toBeGreaterThan(5_000);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  const text = bytes.toString('latin1');
  // Shaped Malayalam runs land in the PDF as embedded image XObjects.
  expect(text).toContain('/Subtype /Image');
  expect(text).toContain('/XObject');
});
