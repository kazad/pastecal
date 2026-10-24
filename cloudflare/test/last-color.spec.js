// @ts-check
/**
 * New events start with the color last used on this calendar, in this browser, driven like a
 * person on `wrangler dev` and checked against what the server saved:
 *   1. A calendar where nobody has picked a color looks and behaves as before (no chip, color 1).
 *   2. Pick a color in the full editor -> the next quick-popup event and the next +Event get it,
 *      and the quick popup says so with a chip that can change it for one event.
 *   3. It is this browser's habit, not the calendar's: nothing about it is saved to the server,
 *      and a second editor's new events still start at color 1.
 * Needs `wrangler dev` on BASE_URL (default http://localhost:8787); seeds its own calendar.
 */
const { test, expect } = require('@playwright/test');

const LIBS = /^(localhost|127\.0\.0\.1|www\.gstatic\.com|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com)$/;

async function open(browser, id) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.__TEST__ = true; });
  // Libraries only; never production data or analytics.
  await ctx.route('**/*', (r) => (LIBS.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  await page.goto('/?backend=cf');
  await page.goto(`/${id}?v=month`);
  await page.waitForFunction(() => window.scheduleObj && document.querySelector('.e-month-view .e-appointment'), null, { timeout: 20_000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}

const onServer = async (page, id) => (await (await page.request.get(`/cal/${id}`)).json()).calendar;
const typeOf = async (page, id, title) => ((await onServer(page, id)).events.find((e) => e.title === title) || {}).type;

// An empty day in the visible month, by date number (the seed keeps 3-27 free of events except the 2nd).
const day = (page, n) => page.locator('.e-month-view .e-work-cells:not(.e-other-month)').nth(n - 1);

async function quickAdd(page, n, title) {
  await day(page, n).click();
  const popup = page.locator('.e-quick-popup-wrapper.e-popup-open .e-cell-popup');
  await expect(popup).toBeVisible();
  await popup.locator('input.e-subject').fill(title);
  return popup;
}

test('a run of events keeps the last color used, per browser, never saved to the calendar', async ({ browser, request }) => {
  const id = `test-lastcolor-${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
  const at = (d, h) => { const x = new Date(); x.setDate(d); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const seed = { title: 'Last color test', options: {}, events: [{ id: 'e1', title: 'Seed', start: at(2, 9), end: at(2, 10), type: 3 }] };
  expect((await request.post(`/cal/${id}`, { data: seed })).status()).toBe(201);

  const { ctx, page } = await open(browser, id);

  // 1. Unchanged default: no chip, and a quick-popup event is color 1.
  let popup = await quickAdd(page, 5, 'Plain');
  await expect(popup.locator('[data-testid="quick-color"]')).toHaveCount(0);
  await popup.locator('.e-event-create').click();
  await expect.poll(() => typeOf(page, id, 'Plain')).toBe(1);

  // 2. Pick "4" in the full editor.
  await day(page, 7).dblclick();
  const dialog = page.locator('.e-schedule-dialog.e-popup-open');
  await expect(dialog).toBeVisible();
  await dialog.locator('input[name="Subject"]').fill('Practice 1');
  await dialog.locator('.custom-field-row-color .e-dropdown-btn').click();
  await page.locator('.e-dropdown-popup.e-popup-open li').nth(3).click();
  await dialog.locator('.e-event-save').click();
  await expect.poll(() => typeOf(page, id, 'Practice 1')).toBe(4);

  // ...the quick popup now says the new event will be "4", and saves it so.
  popup = await quickAdd(page, 8, 'Practice 2');
  const chip = popup.locator('[data-testid="quick-color"]');
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute('title', /used last/);
  await popup.locator('.e-event-create').click();
  await expect.poll(() => typeOf(page, id, 'Practice 2')).toBe(4);

  // ...and so does +Event, by typing.
  await page.locator('[aria-label="Quick add event"]').first().click();
  await expect(page.locator('[data-testid="qa-color-4"]')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.type('Practice 3 tomorrow 5pm');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect.poll(() => typeOf(page, id, 'Practice 3')).toBe(4);

  // The chip changes one event's color; creating it makes that the new "last used".
  popup = await quickAdd(page, 10, 'Lunch');
  await popup.locator('[data-testid="quick-color"]').click();
  await popup.locator('[data-testid="quick-color-2"]').click();
  await popup.locator('.e-event-create').click();
  await expect.poll(() => typeOf(page, id, 'Lunch')).toBe(2);
  await day(page, 12).dblclick();
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector('.e-schedule-dialog input[name="Type"]').value)).toBe('2');
  await dialog.locator('.e-dlg-closeicon-btn, .e-close').first().click();

  // 3. Nothing about it reached the calendar...
  const saved = await onServer(page, id);
  expect(JSON.stringify(saved.options || {})).not.toMatch(/last_?type/i);
  // ...and another editor starts from the default.
  const other = await open(browser, id);
  popup = await quickAdd(other.page, 14, 'Someone else');
  await expect(popup.locator('[data-testid="quick-color"]')).toHaveCount(0);
  await popup.locator('.e-event-create').click();
  await expect.poll(() => typeOf(other.page, id, 'Someone else')).toBe(1);

  await other.ctx.close();
  await ctx.close();
});
