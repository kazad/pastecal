// @ts-check
/**
 * Authoring monthly and yearly repeats: the same choice in each app's editor must save the
 * same rule string, so a calendar edited in either draws the same events everywhere (the feed
 * reads these rules too).
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-repeat
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles', viewport: { width: 1280, height: 800 } });
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;
// The viewport override above keeps a phone project's touch emulation, which changes both editors: desktop flows only.
test.beforeEach(({ isMobile }) => { test.skip(isMobile, 'desktop flows'); });

/** Drive Syncfusion's recurrence editor through its widget API (its own DOM is a thicket of ej2 controls). */
const sfSet = (page, sel, props) => page.evaluate(([s, p]) => { const i = document.querySelector('.e-schedule-dialog ' + s).ej2_instances[0]; Object.assign(i, p); i.dataBind(); }, [sel, props]);

// Each combo: what to choose, and the rule both apps must save. Dentist starts Wed Oct 14.
const COMBOS = [
  { name: 'monthly on day 20', rule: 'FREQ=MONTHLY;BYMONTHDAY=20;INTERVAL=1;',
    sf: async (p) => { await sfSet(p, '.e-repeat-element', { value: 'monthly' }); await p.waitForTimeout(200); await sfSet(p, '.e-month-day', { value: 20 }); },
    nc: async (p) => { await p.locator('[data-testid="editor-repeat"]').selectOption('MONTHLY'); await p.locator('[data-testid="editor-month-day"]').fill('20'); } },
  { name: 'monthly on the last Friday', rule: 'FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1;INTERVAL=1;',
    sf: async (p) => { await sfSet(p, '.e-repeat-element', { value: 'monthly' }); await p.waitForTimeout(200); await p.locator('.e-schedule-dialog input[type=radio][value=daypos]').check({ force: true }); await sfSet(p, '.e-month-pos', { index: 4 }); await sfSet(p, '.e-month-week', { index: 5 }); },
    nc: async (p) => { await p.locator('[data-testid="editor-repeat"]').selectOption('MONTHLY'); await p.locator('[data-testid="editor-month-pos"]').selectOption('-1'); await p.locator('[data-testid="editor-month-weekday"]').selectOption('5'); } },
  { name: 'monthly on the second Wednesday (the start date\'s own pattern)', rule: 'FREQ=MONTHLY;BYDAY=WE;BYSETPOS=2;INTERVAL=1;',
    sf: async (p) => { await sfSet(p, '.e-repeat-element', { value: 'monthly' }); await p.waitForTimeout(200); await p.locator('.e-schedule-dialog input[type=radio][value=daypos]').check({ force: true }); },
    nc: async (p) => { await p.locator('[data-testid="editor-repeat"]').selectOption('MONTHLY'); await p.locator('[data-testid="editor-month-type-pos"]').check(); } },
  { name: 'yearly on March 3', rule: 'FREQ=YEARLY;BYMONTHDAY=3;BYMONTH=3;INTERVAL=1;',
    sf: async (p) => { await sfSet(p, '.e-repeat-element', { value: 'yearly' }); await p.waitForTimeout(200); await p.locator('.e-schedule-dialog input[type=radio][value=day]').check({ force: true }); await sfSet(p, '.e-year-expander-element', { index: 2 }); await sfSet(p, '.e-month-day', { value: 3 }); },
    nc: async (p) => { await p.locator('[data-testid="editor-repeat"]').selectOption('YEARLY'); await p.locator('[data-testid="editor-year-month"]').selectOption('3'); await p.locator('[data-testid="editor-month-day"]').fill('3'); } },
  { name: 'yearly on the last Friday of June', rule: 'FREQ=YEARLY;BYDAY=FR;BYSETPOS=-1;BYMONTH=6;INTERVAL=1;',
    sf: async (p) => { await sfSet(p, '.e-repeat-element', { value: 'yearly' }); await p.waitForTimeout(200); await p.locator('.e-schedule-dialog input[type=radio][value=daypos]').check({ force: true }); await sfSet(p, '.e-year-expander-element', { index: 5 }); await sfSet(p, '.e-month-pos', { index: 4 }); await sfSet(p, '.e-month-week', { index: 5 }); },
    nc: async (p) => { await p.locator('[data-testid="editor-repeat"]').selectOption('YEARLY'); await p.locator('[data-testid="editor-year-month"]').selectOption('6'); await p.locator('[data-testid="editor-month-pos"]').selectOption('-1'); await p.locator('[data-testid="editor-month-weekday"]').selectOption('5'); } },
  { name: 'every 2 months on day 5, 4 times', rule: 'FREQ=MONTHLY;BYMONTHDAY=5;INTERVAL=2;COUNT=4;',
    sf: async (p) => { await sfSet(p, '.e-repeat-element', { value: 'monthly' }); await p.waitForTimeout(200); await sfSet(p, '.e-month-day', { value: 5 }); await sfSet(p, '.e-repeat-interval', { value: 2 }); await sfSet(p, '.e-end-on-element', { value: 'count' }); await p.waitForTimeout(200); await sfSet(p, '.e-recurrence-count', { value: 4 }); },
    nc: async (p) => { await p.locator('[data-testid="editor-repeat"]').selectOption('MONTHLY'); await p.locator('[data-testid="editor-month-day"]').fill('5'); await p.locator('[data-testid="editor-interval"]').fill('2'); await p.locator('[data-testid="editor-end-mode"]').selectOption('count'); await p.locator('[data-testid="editor-count"]').fill('4'); } },
];

for (const app of ['sf', 'nc']) {
  for (const c of COMBOS) {
    test(`${H.APPS[app].label}: ${c.name} saves ${c.rule}`, async ({ page }) => {
      test.skip(phone(page), 'desktop editor');
      await H.openApp(page, app, {});
      await H.setView(page, app, 'Week');
      await H.openEditorFor(page, app, 'Dentist');
      await c[app](page);
      await H.saveEditor(page, app);
      await expect.poll(async () => (await H.savedByTitle(page, 'Dentist'))[0].recurrencerule).toBe(c.rule);
      expect((await H.savedEvents(page)).length).toBe(11);
    });
  }

  test(`${H.APPS[app].label}: a monthly-on-day-20 event is drawn on the 20th of the next month`, async ({ page }) => {
    test.skip(phone(page), 'desktop editor');
    await H.openApp(page, app, {});
    await H.setView(page, app, 'Week');
    await H.openEditorFor(page, app, 'Dentist');
    await COMBOS[0][app](page);
    await H.saveEditor(page, app);
    await H.setView(page, app, 'Month');
    await expect(H.event(page, app, 'Dentist')).toBeVisible();      // Oct 20 on screen
    await page.locator(app === 'sf' ? '.e-toolbar-item.e-next' : '[data-testid="nav-next"]').click();
    await expect(H.event(page, app, 'Dentist')).toBeVisible();      // Nov 20
  });

  test(`${H.APPS[app].label}: saving a repeating event with a rule written by another app leaves the rule exactly as stored`, async ({ page }) => {
    test.skip(phone(page), 'desktop editor');
    test.skip(app === 'sf', 'NativeCal-only guarantee (Syncfusion regenerates its own form); the other apps\' rule must survive a NativeCal edit');
    const other = 'FREQ=MONTHLY;BYDAY=2WE;INTERVAL=1;';   // "second Wednesday" as other calendar apps write it
    await H.openApp(page, app, { events: [{ title: 'Board meeting', start: '2026-10-14T18:00:00.000Z', end: '2026-10-14T19:00:00.000Z', recurrencerule: other }] });
    await H.setView(page, app, 'Week');
    await H.openEditorFor(page, app, 'Board meeting');
    await H.confirmButton(page, app, 'ENTIRE SERIES');
    await page.locator(app === 'sf' ? '.e-schedule-dialog input[name="Subject"]' : '[data-testid="editor-title"]').fill('Board meeting (edited)');
    await H.saveEditor(page, app);
    await expect.poll(async () => (await H.savedByTitle(page, 'Board meeting (edited)')).length).toBe(1);
    expect((await H.savedByTitle(page, 'Board meeting (edited)'))[0].recurrencerule).toBe(other);
  });

  test(`${H.APPS[app].label}: re-opening a monthly-last-Friday event shows its pattern, and saving untouched keeps the rule`, async ({ page }) => {
    test.skip(phone(page), 'desktop editor');
    await H.openApp(page, app, {});
    await H.setView(page, app, 'Week');
    await H.openEditorFor(page, app, 'Dentist');
    await COMBOS[1][app](page);
    await H.saveEditor(page, app);
    await expect.poll(async () => (await H.savedByTitle(page, 'Dentist'))[0].recurrencerule).toBe(COMBOS[1].rule);
    await H.setView(page, app, 'Month');
    await page.locator(app === 'sf' ? '.e-toolbar-item.e-next' : '[data-testid="nav-next"]').click();
    await page.locator(app === 'sf' ? '.e-toolbar-item.e-prev' : '[data-testid="nav-prev"]').click();
    await H.openEditorFor(page, app, 'Dentist');
    if (app === 'sf') await H.confirmButton(page, app, 'ENTIRE SERIES|Edit Series');
    else await H.confirmButton(page, app, 'ENTIRE SERIES');
    if (app === 'nc') {
      await expect(page.locator('[data-testid="editor-month-pos"]')).toHaveValue('-1');
      await expect(page.locator('[data-testid="editor-month-weekday"]')).toHaveValue('5');
    }
    await H.saveEditor(page, app);
    await page.waitForTimeout(500);
    expect((await H.savedByTitle(page, 'Dentist'))[0].recurrencerule).toBe(COMBOS[1].rule);
  });
}
