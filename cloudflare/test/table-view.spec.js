// @ts-check
/**
 * The Table view, driven like a person on `wrangler dev` and checked against what the server
 * saved (GET /cal/<id>), never the app's internals:
 *   - Table is a view in the switcher; a cell edit saves; moving the start keeps the length.
 *   - Select rows (click, Shift+click) -> change their color and move them a week, as ONE
 *     change that Cmd/Ctrl+Z undoes.
 *   - Deleting a repeating series removes its edited occurrence too (nothing orphaned).
 *   - Import rows pasted from a spreadsheet; a downloaded CSV, edited and pasted back,
 *     updates by ID instead of duplicating.
 *   - A view link shows the table read-only; a phone gets cards that edit in place.
 * Needs `wrangler dev` on BASE_URL (default http://localhost:8787); seeds one calendar.
 */
process.env.TZ = 'America/Los_Angeles';   // the seed below is wall-clock times in the config's zone
const { test, expect } = require('@playwright/test');
const fs = require('fs');

const LIBS = /^(localhost|127\.0\.0\.1|www\.gstatic\.com|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com)$/;

async function open(browser, path, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 600, acceptDownloads: true });
  await ctx.addInitScript(() => { window.__TEST__ = true; });
  await ctx.route('**/*', (r) => (LIBS.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  await page.goto('/?backend=cf');
  await page.goto(path);
  await page.waitForFunction(() => window.scheduleObj && document.querySelector('.e-appointment'), null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}

const onServer = async (page, id) => (await (await page.request.get(`/cal/${id}`)).json()).calendar.events;
const byTitle = async (page, id, title) => (await onServer(page, id)).find((e) => e.title === title);
// A local wall-clock time in the page's time zone (the config's America/Los_Angeles), as stored.
const localISO = (page, y, mo, d, h, mi = 0) => page.evaluate(([y, mo, d, h, mi]) => new Date(y, mo - 1, d, h, mi).toISOString(), [y, mo, d, h, mi]);

const row = (page, title) => page.locator('.pc-table-grid tbody tr', { has: page.locator('td.pc-col-title', { hasText: new RegExp(`^${title}$`) }) });
const cell = (page, title, col) => row(page, title).locator(`td.pc-col-${col}`);

test('the Table edits, bulk-changes, deletes, imports and round-trips through the store', async ({ browser, request }) => {
  const id = `test-table-${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
  const at = (d, h, m = 0) => new Date(2026, 9, d, h, m).toISOString();   // seeded from node; checked via the page's zone
  const events = [
    { id: 's1', title: 'Standup', start: at(5, 9), end: at(5, 9, 30), type: 1, recurrencerule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=6;' },
    { id: 's1x', title: 'Standup (moved)', start: at(12, 11), end: at(12, 11, 30), type: 1, recurrenceID: 's1', recurrenceException: '20261012T160000Z' },
    { id: 'a1', title: 'Lunch', start: at(8, 12), end: at(8, 13), type: 2 },
    { id: 'a2', title: 'Dentist', start: at(12, 15), end: at(12, 16), type: 3 },
    { id: 'a3', title: 'Practice', start: at(14, 17), end: at(14, 18, 30), type: 1 },
    { id: 'a4', title: 'Game', start: at(18, 10), end: at(18, 12), type: 1 },
  ];
  expect((await request.post(`/cal/${id}`, { data: { title: 'Table test', options: {}, events } })).status()).toBe(201);
  const view = await (await request.post('/api/create-view', { data: { sourceCalendarId: id } })).json();

  const { ctx, page } = await open(browser, `/${id}?d=2026-10-14&v=month`);
  await page.locator('[data-testid="view-table"]').first().click();
  await expect(page.locator('[data-testid="event-table"]')).toBeVisible();
  await expect(page.locator('.e-month-view')).toBeHidden();
  await expect(page.locator('.pc-table-grid tbody tr')).toHaveCount(6);

  // A cell edit: double-click the title, type, Enter.
  await cell(page, 'Lunch', 'title').dblclick();
  await page.locator('.pc-table-grid .pc-cell-input').fill('Lunch with Sam');
  await page.keyboard.press('Enter');
  await expect.poll(async () => !!(await byTitle(page, id, 'Lunch with Sam'))).toBe(true);

  // Keyboard: on Dentist's start, Enter, type a time, Enter. The length (1h) is kept.
  const dentist = await byTitle(page, id, 'Dentist');
  await cell(page, 'Dentist', 'startTime').click();
  await page.keyboard.press('Enter');
  await page.locator('.pc-table-grid .pc-cell-input').fill('15:30');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await byTitle(page, id, 'Dentist')).start).not.toBe(dentist.start);
  const moved = await byTitle(page, id, 'Dentist');
  expect(new Date(moved.end) - new Date(moved.start)).toBe(3600000);
  expect(await page.evaluate((s) => new Date(s).getHours() + ':' + new Date(s).getMinutes(), moved.start)).toBe('15:30');

  // Select three rows: a click, then Shift+click; color them and move them a week.
  await row(page, 'Dentist').locator('.pc-col-check input').click();
  await row(page, 'Game').locator('.pc-col-check input').click({ modifiers: ['Shift'] });
  await expect(page.locator('[data-testid="table-selected"]')).toHaveText('3 selected');
  await page.locator('[data-testid="bulk-color"]').selectOption('4');
  await expect.poll(async () => (await onServer(page, id)).filter((e) => ['Dentist', 'Practice', 'Game'].includes(e.title)).map((e) => e.type)).toEqual([4, 4, 4]);
  const before = await byTitle(page, id, 'Game');
  await page.locator('[data-testid="bulk-shift-7"]').click();
  await expect.poll(async () => (await byTitle(page, id, 'Game')).start).toBe(new Date(new Date(before.start).getTime() + 7 * 86400000).toISOString());
  // One change: Cmd/Ctrl+Z (focus on the table, not in a field) puts all three back.
  await page.locator('[data-testid="table-grid"]').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await byTitle(page, id, 'Game')).start).toBe(before.start);
  expect((await byTitle(page, id, 'Practice')).start).toBe(at(14, 17));

  await page.getByRole('button', { name: 'Clear' }).click();

  // "Edit" on a repeating row opens the calendar's own editor for the series; its save
  // reaches the server like any grid edit.
  await row(page, 'Standup').locator('.pc-cell-link').click();
  await expect(page.locator('[data-testid="event-table"]')).toHaveCount(0);
  const dialog = page.locator('.e-schedule-dialog.e-popup-open');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.e-recurrenceeditor')).toBeVisible();
  await dialog.locator('input[name="Subject"]').fill('Standup (team)');
  await dialog.locator('.e-event-save').click();
  // The series has an edited occurrence, so the calendar asks whether to reset it: keep it.
  await page.getByRole('dialog', { name: 'Alert' }).locator('button', { hasText: /^No$/ }).click();
  await expect.poll(async () => (await onServer(page, id)).find((e) => e.id === 's1').title).toBe('Standup (team)');

  // Leaving the Table: any view button brings the grid back, even the one it was over (Month).
  await page.locator('[data-testid="view-table"]').first().click();
  await expect(page.locator('.e-toolbar-item.pc-table-view')).toHaveClass(/e-active-view/);
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(page.locator('[data-testid="event-table"]')).toHaveCount(0);
  await expect(page.locator('.e-month-view')).toBeVisible();
  await expect(page.locator('.e-toolbar-item:has(button[aria-label="Month"])')).toHaveClass(/e-active-view/);
  await expect(page.locator('.e-toolbar-item.pc-table-view')).not.toHaveClass(/e-active-view/);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.locator('.e-week-view, .e-vertical-view').first()).toBeVisible();
  await page.locator('[data-testid="view-table"]').first().click();

  // Deleting a repeating series takes its edited occurrence with it.
  await row(page, 'Standup \\(team\\)').locator('.pc-col-check input').click();
  await page.locator('[data-testid="bulk-delete"]').click();
  await expect.poll(async () => (await onServer(page, id)).map((e) => e.id).filter((x) => x.startsWith('s1'))).toEqual([]);
  await expect(page.locator('.pc-table-grid tbody tr')).toHaveCount(4);

  // Import rows as they come from Google Sheets (TSV, own headers, US dates, color names).
  await page.locator('[data-testid="table-import"]').click();
  await page.locator('[data-testid="import-text"]').fill('Event\tDate\tTime\tColor\nTryouts\t10/21/2026\t4:00 PM\tGreen\nTeam party\t10/24/2026\t\tOrange\n');
  await expect(page.locator('[data-testid="import-summary"]')).toHaveText('2 new');
  await page.locator('[data-testid="import-run"]').click();
  await expect.poll(async () => (await byTitle(page, id, 'Tryouts') || {}).type).toBe(4);
  expect((await byTitle(page, id, 'Tryouts')).start).toBe(await localISO(page, 2026, 10, 21, 16));
  expect((await byTitle(page, id, 'Team party')).isAllDay).toBe(true);

  // Round trip: download the CSV, change a time in it, paste it back: an update, not a copy.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid="table-download"]').click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '');
  expect(csv.split('\r\n')[0]).toMatch(/^Title,Start date,Start time,End date,End time/);
  const edited = csv.replace(/^Lunch with Sam,2026-10-08,12:00,2026-10-08,13:00/m, 'Lunch with Sam,2026-10-08,12:30,2026-10-08,13:30');
  expect(edited).not.toBe(csv);
  const count = (await onServer(page, id)).length;
  await page.locator('[data-testid="table-import"]').click();
  await page.locator('[data-testid="import-text"]').fill(edited);
  await expect(page.locator('[data-testid="import-summary"]')).toHaveText(`1 to update · ${count - 1} unchanged`);
  await page.locator('[data-testid="import-run"]').click();
  await expect.poll(async () => (await byTitle(page, id, 'Lunch with Sam')).start).toBe(await localISO(page, 2026, 10, 8, 12, 30));
  expect((await onServer(page, id)).length).toBe(count);
  await ctx.close();

  // A view link: the same rows, read-only (no selection, no import, no editing), still downloadable.
  const ro = await open(browser, `/view/${view.publicViewId}?v=table`);
  await expect(ro.page.locator('[data-testid="event-table"]')).toBeVisible();
  await expect(ro.page.locator('.pc-table-grid tbody tr')).toHaveCount(count);
  await expect(ro.page.locator('.pc-col-check')).toHaveCount(0);
  await expect(ro.page.locator('[data-testid="table-import"]')).toHaveCount(0);
  await expect(ro.page.locator('[data-testid="table-add"]')).toHaveCount(0);
  await cell(ro.page, 'Tryouts', 'title').dblclick();
  await expect(ro.page.locator('.pc-cell-input')).toHaveCount(0);
  await expect(ro.page.locator('[data-testid="table-download"]')).toBeVisible();
  await ro.ctx.close();

  // A phone: cards; tap one, change its title in place.
  const phone = await open(browser, `/${id}?v=table`, { width: 390, height: 844 });
  await expect(phone.page.locator('[data-testid="table-cards"]')).toBeVisible();
  const card = phone.page.locator('.pc-card', { hasText: 'Tryouts' });
  await card.locator('.pc-card-main').click();
  const title = card.locator('.pc-card-form input[type="text"]');
  await title.fill('Tryouts (gym B)');
  await title.press('Enter');
  await title.blur();
  await expect.poll(async () => !!(await byTitle(phone.page, id, 'Tryouts (gym B)'))).toBe(true);
  await phone.ctx.close();
});
