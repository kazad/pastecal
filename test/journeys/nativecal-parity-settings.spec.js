// @ts-check
/**
 * Settings-level parity journeys (categories, date format, ...): same flow in both apps,
 * asserting on what is saved or shown. Homepage calendar (localStorage), fixed clock.
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-settings
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;

// "+ Add category": a ninth color, saved with the calendar, and a ninth filter dot.
for (const app of ['sf', 'nc']) {
  test(`${H.APPS[app].label}: + Add category adds a ninth color and label to the calendar`, async ({ page }) => {
    test.skip(phone(page), 'desktop settings panel');
    await H.openApp(page, app, {});
    await page.locator('[data-testid="settings-button-desktop"]').click();
    await page.locator('[data-testid="add-category"]').click();
    await expect.poll(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('calendar')).options.colors || [])).length).toBe(9);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('calendar')).options);
    expect(saved.typeLabels.length).toBe(9);
    expect(saved.colors[8]).toMatch(/^#[0-9a-f]{6}$/i);
    // the search filter gets a ninth dot, so a dot always matches a type
    await page.locator('[aria-label="Search events"]').click();
    await expect(page.locator('button[role="switch"]')).toHaveCount(9);
    await expect(page.locator('button[role="switch"]').nth(8)).toHaveAttribute('aria-checked', 'true');
  });

  test(`${H.APPS[app].label}: a new category can be picked on an event and is saved as type 9`, async ({ page }) => {
    test.skip(phone(page), 'desktop settings panel');
    await H.openApp(page, app, {});
    await page.locator('[data-testid="settings-button-desktop"]').click();
    await page.locator('[data-testid="add-category"]').click();
    await page.locator('#closeAllPanels, [aria-label="Close"]').locator('visible=true').first().click().catch(() => {});
    await H.setView(page, app, 'Week');
    await H.openEditorFor(page, app, 'Dentist');
    if (app === 'sf') {
      await page.locator('.e-schedule-dialog .custom-field-row-color .e-dropdown-btn').click();
      await page.locator('.e-dropdown-popup.e-popup-open li').nth(8).click();
    } else {
      await page.locator('[data-testid="editor-color"]').click();
      await page.locator('[data-testid="editor-color-9"]').click();
    }
    await H.saveEditor(page, app);
    await expect.poll(async () => Number((await H.savedByTitle(page, 'Dentist'))[0].type)).toBe(9);
  });
}
