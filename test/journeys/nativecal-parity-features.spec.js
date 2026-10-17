// @ts-check
/**
 * Parity journeys for features NativeCal had to gain to replace Syncfusion: the same user flow
 * against both apps, asserting on what is on screen and what was saved. Homepage calendar
 * (localStorage), fixed clock; see parity-helpers.js.
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-features
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;
const rangeTitle = (page, app) => page.locator(app === 'sf' ? '.e-toolbar-item.e-date-range' : '[data-testid="current-date-range"]');

// ---------------------------------------------------------------------------------------
// A multi-day timed event that wraps onto the next week row shows « and » at the clipped ends,
// as Syncfusion draws it (Red-eye flight, Sat Oct 17 10 PM -> Sun Oct 18 2 AM).
// ---------------------------------------------------------------------------------------
test('native: the wrapped ends of a multi-day event carry continuation arrows', async ({ page }) => {
  test.skip(phone(page), 'desktop month grid');
  await H.openApp(page, 'nc', {});
  const bars = page.locator('.nc-bar', { hasText: 'Red-eye flight' });
  await expect(bars).toHaveCount(2);
  await expect(bars.nth(0).locator('.nc-clip')).toHaveText('»');   // Saturday end of the first row
  await expect(bars.nth(1).locator('.nc-clip')).toHaveText('«');   // Sunday start of the next row
});

// ---------------------------------------------------------------------------------------
// Resizing / moving ONE occurrence of a repeating event writes an exception row.
// ---------------------------------------------------------------------------------------
for (const app of ['sf', 'nc']) {
  test(`${H.APPS[app].label}: resizing one occurrence of a repeating event lengthens just that one`, async ({ page }) => {
    test.skip(phone(page), 'resize is off on touch devices');
    await H.openApp(page, app, {});
    await H.setView(page, app, 'Week');
    const ev = page.locator(H.eventSel(app), { hasText: 'Team standup' }).nth(1);   // Wed Oct 14
    await ev.hover();
    const hb = await ev.locator(app === 'sf' ? '.e-event-resize.e-bottom-handler' : '.nc-resize').boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 10, { steps: 3 });
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 48, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await H.savedEvents(page)).filter((e) => e.recurrenceID).length).toBe(1);
    const [occ] = (await H.savedEvents(page)).filter((e) => e.recurrenceID);
    expect(occ.recurrenceID).toBe('e1');
    expect(new Date(occ.start).getTime()).toBe(await H.day(page, 14, 9));
    expect(new Date(occ.end).getTime()).toBe(await H.day(page, 14, 10, 30));
    const series = (await H.savedEvents(page)).find((e) => e.id === 'e1');
    expect(new Date(series.end).getTime() - new Date(series.start).getTime()).toBe(30 * 60000);   // the series keeps its length
    expect(String(series.recurrenceException || '')).not.toBe('');
  });
}

// ---------------------------------------------------------------------------------------
// Color filter: the grid hides what is switched off, says so in a banner, and never loses the
// hidden events when something else is dragged.
// ---------------------------------------------------------------------------------------
for (const app of ['sf', 'nc']) {
  test.describe(`color filter: ${H.APPS[app].label}`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(phone(page), 'the filter lives in the desktop search panel');
      await H.openApp(page, app, {});
      await page.locator('[aria-label="Search events"]').click();
    });
    const dot = (page, i) => page.locator('button[role="switch"]').nth(i);
    const banner = (page) => page.locator('[data-testid="hidden-events-banner"]');

    test('switching a color off hides its events and the banner counts them; Show all restores', async ({ page }) => {
      await H.setView(page, app, 'Week');
      await expect(banner(page)).toHaveCount(0);
      await dot(page, 1).click();                         // type 2: Dentist this week (Soccer is next week)
      await expect(H.event(page, app, 'Dentist')).toHaveCount(0);
      await expect(H.event(page, app, 'Lunch with Sam')).toBeVisible();
      await expect(banner(page)).toContainText(/1 .*event is hidden/);
      await banner(page).getByRole('button', { name: 'Show all events' }).click();
      await expect(banner(page)).toHaveCount(0);
      await expect(H.event(page, app, 'Dentist')).toBeVisible();
    });

    test('the banner stays up on a month with none of the hidden events, and says so', async ({ page }) => {
      await dot(page, 1).click();
      await page.locator(app === 'sf' ? '.e-toolbar-item.e-next' : '[data-testid="nav-next"]').click();
      await expect(banner(page)).toContainText(/hidden — none in this view/);
    });

    test('dragging another event while a color is hidden keeps the hidden events', async ({ page }) => {
      await dot(page, 1).click();
      const from = await H.event(page, app, 'Lunch with Sam').boundingBox();
      const to = await (await H.monthCell(page, app, 16)).boundingBox();
      await page.mouse.move(from.x + 30, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 60, from.y + from.height / 2 + 4, { steps: 4 });
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await page.mouse.up();
      await expect.poll(async () => (await H.savedByTitle(page, 'Lunch with Sam'))[0].start).toContain('2026-10-16');
      const titles = (await H.savedEvents(page)).map((e) => e.title);
      expect(titles).toContain('Dentist');
      expect(titles).toContain('Soccer');
      expect(titles.length).toBe(11);
    });

    test('clicking a search result shows that event\'s week', async ({ page }) => {
      await page.locator('input[placeholder*="earch" i]:visible').first().fill('Dentist');
      await page.getByText('Dentist', { exact: true }).locator('visible=true').first().click();
      await expect(rangeTitle(page, app)).toContainText(/October 11 - 17, 2026|October 11 - 17, 2026/);
      await expect(H.event(page, app, 'Dentist')).toBeVisible();
    });
  });
}
