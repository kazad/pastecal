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

// Date format / time format in the editor: the same Settings drive both apps' date boxes.
const settingsWith = (dateFormat, timeFormat) => ({
  firstDayOfWeek: '0', timeFormat, defaultView: 'Month', customViewDuration: 3, customViewUnit: 'Months',
  startHour: '05:00', darkMode: 'light', dateFormat,
});
for (const app of ['sf', 'nc']) {
  for (const [fmt, shown] of [['us', '10/14/26'], ['eu', '14/10/2026'], ['iso', '2026-10-14']]) {
    test(`${H.APPS[app].label}: the editor shows dates as ${fmt} (${shown})`, async ({ page }) => {
      test.skip(phone(page), 'desktop');
      await H.openApp(page, app, { settings: settingsWith(fmt, '12') });
      await H.setView(page, app, 'Week');
      await H.openEditorFor(page, app, 'Dentist');
      const start = app === 'sf' ? page.locator('.e-schedule-dialog input[name="StartTime"]') : page.locator('[data-testid="editor-start-date"]');
      expect(await start.inputValue()).toContain(shown);
    });
  }

  test(`${H.APPS[app].label}: a date and time typed in the chosen format (eu, 24-hour) are saved`, async ({ page }) => {
    test.skip(phone(page), 'desktop');
    await H.openApp(page, app, { settings: settingsWith('eu', '24') });
    await H.setView(page, app, 'Week');
    await H.openEditorFor(page, app, 'Dentist');
    // 24-hour: the existing 2 PM shows as 14:00 (not "02:00 PM")
    const shownStart = app === 'sf' ? await page.locator('.e-schedule-dialog input[name="StartTime"]').inputValue() : await page.locator('[data-testid="editor-start-time"]').inputValue();
    expect(shownStart).toContain('14:00');
    expect(shownStart).not.toMatch(/PM/);
    if (app === 'sf') {
      await page.locator('.e-schedule-dialog input[name="StartTime"]').fill('16/10/2026 15:30');
      await page.keyboard.press('Tab');
      await page.locator('.e-schedule-dialog input[name="EndTime"]').fill('16/10/2026 16:30');
      await page.keyboard.press('Tab');
    } else {
      await page.locator('[data-testid="editor-start-date"]').fill('16/10/2026');
      await page.locator('[data-testid="editor-start-time"]').fill('15:30');
      await page.locator('[data-testid="editor-end-date"]').fill('16/10/2026');
      await page.locator('[data-testid="editor-end-time"]').fill('16:30');
    }
    await H.saveEditor(page, app);
    await expect.poll(async () => new Date((await H.savedByTitle(page, 'Dentist'))[0].start).getTime()).toBe(await H.day(page, 16, 15, 30));
    expect(new Date((await H.savedByTitle(page, 'Dentist'))[0].end).getTime()).toBe(await H.day(page, 16, 16, 30));
  });

  test(`${H.APPS[app].label}: an unreadable date is put back, not saved`, async ({ page }) => {
    test.skip(phone(page), 'desktop');
    test.fixme(app === 'sf', 'Syncfusion strictMode behaviour differs (it clears the box); NativeCal puts the previous value back.');
    await H.openApp(page, app, { settings: settingsWith('us', '12') });
    await H.setView(page, app, 'Week');
    await H.openEditorFor(page, app, 'Dentist');
    await page.locator('[data-testid="editor-start-date"]').fill('not a date');
    await page.locator('[data-testid="editor-title"]').click();
    expect(await page.locator('[data-testid="editor-start-date"]').inputValue()).toBe('10/14/26');
  });
}

// The configurable fourth view ("N Weeks" / "N Months") from Settings and from links.
const viewButton = (page, app, re) => page.locator(app === 'sf' ? '.e-toolbar-item.e-views' : '.nc-views button', { hasText: re });
const activeView = (page, app, re) => page.locator(app === 'sf' ? '.e-toolbar-item.e-views.e-active-view' : '.nc-views button.on', { hasText: re });
const SF_CUSTOM_OPEN_BUG = 'PRODUCTION: Syncfusion names the fourth button correctly but does not open on it (the default-view / ?v= activation lands on Week or Day instead).';
for (const app of ['sf', 'nc']) {
  test(`${H.APPS[app].label}: a custom view of 2 Weeks names the fourth view button "2 Weeks"`, async ({ page }) => {
    test.skip(phone(page), 'desktop toolbar');
    await H.openApp(page, app, { settings: { ...settingsWith('us', '12'), defaultView: 'Custom', customViewDuration: 2, customViewUnit: 'Weeks' } });
    await expect(viewButton(page, app, /^\s*2 weeks\s*$/i)).toHaveCount(1);
    await expect(viewButton(page, app, /^\s*3 months\s*$/i)).toHaveCount(0);
  });

  test(`${H.APPS[app].label}: a custom default view of 2 Weeks opens on it and shows both weeks`, async ({ page }) => {
    test.skip(phone(page), 'desktop toolbar');
    test.fixme(app === 'sf', SF_CUSTOM_OPEN_BUG);
    await H.openApp(page, app, { settings: { ...settingsWith('us', '12'), defaultView: 'Custom', customViewDuration: 2, customViewUnit: 'Weeks' } });
    await expect(activeView(page, app, /2 weeks/i)).toHaveCount(1);
    // Oct 11 - 24: the standups of Oct 12, 14, 16, 19, 21 and 23
    await expect(page.locator(H.eventSel(app), { hasText: 'Team standup' })).toHaveCount(6);
  });

  test(`${H.APPS[app].label}: ?v=12w opens a 12 Weeks view for this visit`, async ({ page }) => {
    test.skip(phone(page), 'desktop toolbar');
    test.fixme(app === 'sf', SF_CUSTOM_OPEN_BUG);
    await H.openApp(page, app, {});
    await page.goto(`${H.APPS[app].path}?v=12w`);
    await H.settled(page, app);
    await expect(activeView(page, app, /12 weeks/i)).toHaveCount(1);
  });

  test(`${H.APPS[app].label}: ?v=custom&dur=6&unit=months opens a 6 Months view`, async ({ page }) => {
    test.skip(phone(page), 'desktop toolbar');
    test.fixme(app === 'sf', SF_CUSTOM_OPEN_BUG);
    await H.openApp(page, app, {});
    await page.goto(`${H.APPS[app].path}?v=custom&dur=6&unit=months`);
    await H.settled(page, app);
    await expect(activeView(page, app, /6 months/i)).toHaveCount(1);
  });
}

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
