// @ts-check
/**
 * Parity journeys: the SAME user flows driven against the Syncfusion app (production, "/")
 * and NativeCal ("/nativecal/"), asserting on what each one SAVED, not on how it drew.
 * If NativeCal is to replace Syncfusion, every flow here must leave the same data behind.
 *
 * Both run on the homepage calendar, whose events live in localStorage ("calendar"), so the
 * journeys never touch the shared database. Clock is fixed at Wed Oct 14 2026 10:30 local;
 * see parity-helpers.js for the seeded events.
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity
 *
 * Known gaps are test.fixme with the reason; remove the fixme when the gap is closed.
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;
const press = (page, loc) => (phone(page) ? loc.tap() : loc.click());
/** Local epoch ms for Oct `d` 2026 at h:m, in the BROWSER's zone (fr runs in Paris). */
const at = (page, d, h = 0, m = 0) => H.day(page, d, h, m);

for (const app of ['sf', 'nc']) {
  test.describe(`parity: ${H.APPS[app].label}`, () => {
    test.beforeEach(async ({ page }) => {
      await H.openApp(page, app, { settings: undefined });
    });

    const titleBox = (page) => page.locator(app === 'sf'
      ? '.e-quick-popup-wrapper.e-popup-open input.e-subject'
      : '[data-testid="quick-create-title"]');
    const quickSave = (page) => page.locator(app === 'sf'
      ? '.e-quick-popup-wrapper.e-popup-open .e-event-create'
      : '[data-testid="quick-create-save"]');
    const editorTitle = (page) => H.editorDialog(page, app).locator(app === 'sf' ? 'input[name="Subject"]' : '[data-testid="editor-title"]');

    test('quick-add on a month day saves an all-day event: local midnight start, exclusive end', async ({ page }) => {
      await press(page, await H.monthCell(page, app, 24));
      if (app === 'sf' && phone(page)) {
        // Syncfusion on a phone: the first tap only selects the day and shows "+ New Event";
        // that button opens the full editor (no quick popup). NativeCal opens its quick popup at once.
        await page.getByText('New Event', { exact: false }).locator('visible=true').first().tap();
        await editorTitle(page).fill('Parity trip');
        await H.saveEditor(page, app);
      } else {
        await titleBox(page).fill('Parity trip');
        await quickSave(page).click();
      }
      await expect.poll(async () => (await H.savedByTitle(page, 'Parity trip')).length).toBe(1);
      const [e] = await H.savedByTitle(page, 'Parity trip');
      expect(e.isAllDay).toBe(true);
      expect(new Date(e.start).getTime()).toBe(await at(page, 24));
      // Both apps write the exclusive end: the next local midnight, as an ISO string.
      const endMs = new Date(e.end).getTime();
      expect(typeof e.start).toBe('string');
      expect(typeof e.end).toBe('string');
      expect(endMs).toBe(await at(page, 25));   // both apps store the same form
      expect(e.type).toBe(1);
    });

    test('quick-add on a week slot saves a timed event starting at that slot', async ({ page }) => {
      test.skip(phone(page), 'week view slots are exercised on desktop; the phone grid is covered by the month tap above');
      await H.setView(page, app, 'Week');
      await H.hitSlot(page, app, 15, 9);
      await titleBox(page).fill('Parity call');
      await quickSave(page).click();
      await expect.poll(async () => (await H.savedByTitle(page, 'Parity call')).length).toBe(1);
      const [e] = await H.savedByTitle(page, 'Parity call');
      expect(e.isAllDay).toBeFalsy();
      expect(new Date(e.start).getTime()).toBe(await at(page, 15, 9));
      expect(new Date(e.end).getTime()).toBeGreaterThan(new Date(e.start).getTime());
    });

    test('edit: renaming through the editor changes only the title', async ({ page }) => {
      await H.setView(page, app, 'Week');
      const before = (await H.savedByTitle(page, 'Dentist'))[0];
      await H.openEditorFor(page, app, 'Dentist');
      await editorTitle(page).fill('Dentist (moved)');
      await H.saveEditor(page, app);
      await expect.poll(async () => (await H.savedByTitle(page, 'Dentist (moved)')).length).toBe(1);
      const after = (await H.savedByTitle(page, 'Dentist (moved)'))[0];
      expect(after.id).toBe(before.id);
      expect(new Date(after.start).getTime()).toBe(new Date(before.start).getTime());
      expect(new Date(after.end).getTime()).toBe(new Date(before.end).getTime());
      expect(after.description).toBe(before.description);
      expect(after.type).toBe(before.type);
      expect((await H.savedEvents(page)).length).toBe(11);
    });

    test('edit: an all-day event stays all-day with the same dates', async ({ page }) => {
      const before = (await H.savedByTitle(page, 'Conference'))[0];
      await H.openEditorFor(page, app, 'Conference');
      await editorTitle(page).fill('Conference 2');
      await H.saveEditor(page, app);
      await expect.poll(async () => (await H.savedByTitle(page, 'Conference 2')).length).toBe(1);
      const after = (await H.savedByTitle(page, 'Conference 2'))[0];
      expect(after.isAllDay).toBe(true);
      expect(new Date(after.start).getTime()).toBe(new Date(before.start).getTime());
      expect(new Date(after.end).getTime()).toBe(new Date(before.end).getTime());
    });

    test('delete: asks first, then removes just that event', async ({ page }) => {
      await H.pressDeleteFor(page, app, 'Lunch with Sam');
      await expect(H.confirmDialog(page, app)).toBeVisible();
      await H.confirmButton(page, app, 'DELETE');
      await expect.poll(async () => (await H.savedByTitle(page, 'Lunch with Sam')).length).toBe(0);
      expect((await H.savedEvents(page)).length).toBe(10);
    });

    test('delete: Cancel keeps the event', async ({ page }) => {
      await H.pressDeleteFor(page, app, 'Lunch with Sam');
      await H.confirmButton(page, app, 'CANCEL');
      expect((await H.savedByTitle(page, 'Lunch with Sam')).length).toBe(1);
    });

    test('delete then press Undo in the toast brings the event back', async ({ page }) => {
      await H.pressDeleteFor(page, app, 'Lunch with Sam');
      await H.confirmButton(page, app, 'DELETE');
      await expect.poll(async () => (await H.savedByTitle(page, 'Lunch with Sam')).length).toBe(0);
      await page.getByText('Undo', { exact: true }).first().click();
      await expect.poll(async () => (await H.savedByTitle(page, 'Lunch with Sam')).length).toBe(1);
    });

    test('delete then undo with Cmd/Ctrl+Z brings the event back', async ({ page }) => {
      test.skip(phone(page), 'keyboard shortcut');
      test.fixme(true, app === 'sf'
        ? 'PRODUCTION BUG (found by this test): app.js _undoShortcutHandler bails when document.querySelector(\'[aria-modal="true"]\') matches, and Syncfusion keeps aria-modal="true" on its CLOSED editor/quick dialogs, so after any dialog has been opened once Cmd+Z does nothing. NativeCal has no Cmd+Z undo at all.'
        : 'NativeCal has no Cmd/Ctrl+Z or server-history undo. Needs EventStore wiring like app.js store().');
      await H.pressDeleteFor(page, app, 'Lunch with Sam');
      await H.confirmButton(page, app, 'DELETE');
      await expect.poll(async () => (await H.savedByTitle(page, 'Lunch with Sam')).length).toBe(0);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await expect.poll(async () => (await H.savedByTitle(page, 'Lunch with Sam')).length).toBe(1);
    });

    test('recurring: "Edit Event" on one occurrence saves an exception row and stamps the series', async ({ page }) => {
      await H.openEditorFor(page, app, 'Team standup');
      await H.confirmButton(page, app, 'EDIT EVENT');
      await editorTitle(page).fill('Standup (late)');
      await H.saveEditor(page, app);
      await expect.poll(async () => (await H.savedByTitle(page, 'Standup (late)')).length).toBe(1);
      const [occ] = await H.savedByTitle(page, 'Standup (late)');
      const [series] = await H.savedByTitle(page, 'Team standup');
      expect(series.id).toBe('e1');
      expect(occ.recurrenceID).toBe('e1');
      expect(String(series.recurrenceException || '')).toContain('2026');
      expect(series.recurrencerule).toContain('FREQ=WEEKLY');
    });

    test('recurring: "Entire series" edit renames the series without creating exceptions', async ({ page }) => {
      await H.openEditorFor(page, app, 'Team standup');
      await H.confirmButton(page, app, 'ENTIRE SERIES');
      await editorTitle(page).fill('Daily sync');
      await H.saveEditor(page, app);
      await expect.poll(async () => (await H.savedByTitle(page, 'Daily sync')).length).toBe(1);
      const rows = await H.savedEvents(page);
      expect(rows.filter((e) => e.recurrenceID).length).toBe(0);
      expect(rows.length).toBe(11);
    });

    test('recurring: deleting one occurrence adds an exception and keeps the series', async ({ page }) => {
      await H.pressDeleteFor(page, app, 'Team standup');
      await H.confirmButton(page, app, 'DELETE EVENT');
      await expect.poll(async () => String((await H.savedByTitle(page, 'Team standup'))[0]?.recurrenceException || '')).not.toBe('');
      const rows = await H.savedEvents(page);
      expect(rows.length).toBe(11);
      expect(rows.find((e) => e.id === 'e1').recurrencerule).toContain('FREQ=WEEKLY');
    });

    test('recurring: deleting the entire series removes it', async ({ page }) => {
      await H.pressDeleteFor(page, app, 'Team standup');
      await H.confirmButton(page, app, 'ENTIRE SERIES');
      await expect.poll(async () => (await H.savedByTitle(page, 'Team standup')).length).toBe(0);
      expect((await H.savedEvents(page)).length).toBe(10);
    });

    test('drag in month view moves a timed event to another day, keeping its time', async ({ page }) => {
      test.skip(phone(page), 'Syncfusion turns drag off on touch devices; so does NativeCal');
      const before = (await H.savedByTitle(page, 'Lunch with Sam'))[0];
      const from = await H.event(page, app, 'Lunch with Sam').boundingBox();
      const to = await (await H.monthCell(page, app, 16)).boundingBox();
      await page.mouse.move(from.x + 30, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 60, from.y + from.height / 2 + 4, { steps: 4 });
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await page.mouse.up();
      await expect.poll(async () => new Date((await H.savedByTitle(page, 'Lunch with Sam'))[0].start).getTime())
        .toBe(new Date(before.start).getTime() + 2 * 86400000);
    });

    test('drag in week view moves an event later in the day by the dragged distance', async ({ page }) => {
      test.skip(phone(page), 'drag is off on touch devices');
      await H.setView(page, app, 'Week');
      const before = (await H.savedByTitle(page, 'Lunch with Sam'))[0];
      const box = await H.event(page, app, 'Lunch with Sam').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + 20, { steps: 3 });
      await page.mouse.move(box.x + box.width / 2, box.y + 12 + 96, { steps: 10 });
      await page.mouse.up();
      await expect.poll(async () => new Date((await H.savedByTitle(page, 'Lunch with Sam'))[0].start).getTime())
        .toBe(new Date(before.start).getTime() + 2 * 3600000);
      const after = (await H.savedByTitle(page, 'Lunch with Sam'))[0];
      expect(new Date(after.end).getTime() - new Date(after.start).getTime()).toBe(3600000);
    });

    test('resize in week view lengthens an event by the dragged distance', async ({ page }) => {
      test.skip(phone(page), 'resize is off on touch devices');
      await H.setView(page, app, 'Week');
      const before = (await H.savedByTitle(page, 'Lunch with Sam'))[0];
      const ev = H.event(page, app, 'Lunch with Sam');
      await ev.hover();
      const handle = ev.locator(app === 'sf' ? '.e-event-resize.e-bottom-handler' : '.nc-resize');
      const hb = await handle.boundingBox();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.down();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 10, { steps: 3 });
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 48, { steps: 8 });
      await page.mouse.up();
      await expect.poll(async () => {
        const e = (await H.savedByTitle(page, 'Lunch with Sam'))[0];
        return new Date(e.end).getTime() - new Date(e.start).getTime();
      }).toBe(2 * 3600000);
      const after = (await H.savedByTitle(page, 'Lunch with Sam'))[0];
      expect(new Date(after.start).getTime()).toBe(new Date(before.start).getTime());
    });

    test('drag-moving one occurrence of a repeating event moves just that occurrence', async ({ page }) => {
      test.skip(phone(page), 'drag is off on touch devices');
      test.fixme(app === 'nc', 'NativeCal does not drag or resize repeating events (startDrag returns for occ.recurring); Syncfusion offers Edit Event / Entire Series and writes an exception row.');
      // The third standup on screen is Fri Oct 9; moving it to Sat Oct 10 skips no later occurrence
      // (Syncfusion refuses a move that jumps over the next one).
      const from = await page.locator(H.eventSel(app), { hasText: 'Team standup' }).nth(2).boundingBox();
      const to = await (await H.monthCell(page, app, 10)).boundingBox();
      await page.mouse.move(from.x + 30, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 60, from.y + from.height / 2 + 4, { steps: 4 });
      await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 12 });
      await page.mouse.up();
      // Syncfusion moves just that occurrence without asking (it shows the broken-repeat icon).
      await expect.poll(async () => (await H.savedEvents(page)).filter((e) => e.recurrenceID).length).toBe(1);
      const [moved] = (await H.savedEvents(page)).filter((e) => e.recurrenceID);
      expect(new Date(moved.start).getTime()).toBe(await at(page, 10, 9));
    });

    test('opening the page with ?v=week&d=2026-11-03 lands on that week (shareable "current view" links)', async ({ page }) => {
      test.skip(phone(page), 'phones fold the view/date into a shorter title');
      await page.goto(`${H.APPS[app].path}?v=week&d=2026-11-03`);
      await H.settled(page, app);
      const title = await page.locator(app === 'sf' ? '.e-toolbar-item.e-date-range' : '[data-testid="current-date-range"]').innerText();
      expect(title).toMatch(/Nov(ember)? 0?[12] ?- ?0?[78], 2026/);
    });

    test('settings: 24-hour time shows in the grid (saved setting)', async ({ page }) => {
      await page.evaluate(() => localStorage.setItem('pastecal_global_settings', JSON.stringify({
        firstDayOfWeek: '1', timeFormat: '24', defaultView: 'Month', customViewDuration: 3, customViewUnit: 'Months',
        startHour: '05:00', darkMode: 'light', dateFormat: 'auto' })));
      await page.reload();
      await H.settled(page, app);
      await expect(H.event(page, app, 'Team standup')).toContainText(/09:00(?! ?[AP]M)/);
      // Monday first: the first weekday header is Monday
      const first = await page.locator(app === 'sf' ? '.e-month-view .e-header-cells' : '.nc-weekday').first().innerText();
      expect(first.trim()).toMatch(/^Mon/);
    });

    test('+Event: typing a sentence and picking a color saves that color and a complete time range', async ({ page }) => {
      test.skip(phone(page), 'the +Event button lives in the phone menu; covered on desktop');
      await page.locator('button:has-text("+Event"), [aria-label="Quick add event"]').locator('visible=true').first().click();
      await page.locator('textarea').locator('visible=true').first().fill('Parity lunch on Oct 20 at 12pm');
      await page.locator('[data-testid="qa-color-3"]').click();
      await page.getByRole('button', { name: 'Create' }).click();
      await expect.poll(async () => (await H.savedByTitle(page, 'Parity lunch')).length).toBe(1);
      const [e] = await H.savedByTitle(page, 'Parity lunch');
      expect(Number(e.type)).toBe(3);
      expect(new Date(e.start).getTime()).toBe(await at(page, 20, 12));
      expect(new Date(e.end).getTime()).toBeGreaterThan(new Date(e.start).getTime());
    });

    test('"+N more" lists the day\'s events in a popup and each opens its quick-info', async ({ page }) => {
      const more = page.locator(app === 'sf' ? '.e-month-view .e-more-indicator' : '[data-testid="more-events"]').first();
      await press(page, more);
      const pop = page.locator(app === 'sf' ? '.e-more-popup-wrapper.e-popup-open' : '[data-testid="more-popup"]');
      await expect(pop).toBeVisible();
      await expect(pop).toContainText('Dentist');
      await press(page, pop.getByText('Dentist').first());
      await expect(H.quickPopup(page, app)).toContainText('Dentist');
    });

    test('the personal default view setting decides the opening view', async ({ page }) => {
      test.skip(phone(page), 'phones fold the view into a shorter title');
      await page.evaluate(() => localStorage.setItem('pastecal_global_settings', JSON.stringify({
        firstDayOfWeek: '0', timeFormat: '12', defaultView: 'Week', customViewDuration: 3, customViewUnit: 'Months',
        startHour: '05:00', darkMode: 'light', dateFormat: 'auto' })));
      await page.reload();
      await H.settled(page, app);
      // Week of Oct 11 - 17 (a month would read "October 2026")
      await expect(page.locator(app === 'sf' ? '.e-toolbar-item.e-date-range' : '[data-testid="current-date-range"]'))
        .toContainText(/October 11 - 17, 2026/);
    });

    test('a corrupt saved draft still opens the calendar, with the sample event and locale defaults', async ({ page, browser }) => {
      const ctx = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/'), locale: 'en-US', timezoneId: 'America/Los_Angeles' });
      const p = await ctx.newPage();
      await p.clock.setFixedTime(new Date(H.NOW));
      await p.addInitScript(() => {
        try { localStorage.setItem('calendar', '{not json'); localStorage.setItem('pastecal_welcome_seen', '1'); } catch (e) { /* blocked */ }
      });
      await p.goto(H.APPS[app].path);
      // A fresh sample calendar: its one event is drawn, and the title is the default.
      await expect(H.event(p, app, 'Sample event')).toBeVisible({ timeout: 15000 });
      await expect(p.locator('body')).toContainText('New Calendar');
      await ctx.close();
    });

    test('corrupt saved settings fall back to the locale defaults (12-hour, Sunday first in en-US)', async ({ page, browser }) => {
      const ctx = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/'), locale: 'en-US', timezoneId: 'America/Los_Angeles' });
      const p = await ctx.newPage();
      await p.clock.setFixedTime(new Date(H.NOW));
      await p.addInitScript(() => {
        try { localStorage.setItem('pastecal_global_settings', '[1,'); localStorage.setItem('pastecal_welcome_seen', '1'); } catch (e) { /* blocked */ }
      });
      await p.goto(H.APPS[app].path);
      await expect(H.event(p, app, 'Sample event')).toBeVisible({ timeout: 15000 });
      await expect(H.event(p, app, 'Sample event')).toContainText(/12:00 PM/);
      const first = await p.locator(app === 'sf' ? '.e-month-view .e-header-cells' : '.nc-weekday').first().innerText();
      expect(first.trim()).toMatch(/^Sun/);
      await ctx.close();
    });

    test('quick-add with no end time saves a one-hour event instead of dropping it', async ({ page }) => {
      const start = new Date('2026-10-20T19:00:00.000Z').toISOString();
      await page.evaluate((s) => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        vm.handleQuickAddEvent({ subject: 'No end given', startDateTime: s, endDateTime: null, type: 1, isAllDay: false });
      }, start);
      await expect.poll(async () => (await H.savedByTitle(page, 'No end given')).length).toBe(1);
      const [e] = await H.savedByTitle(page, 'No end given');
      expect(new Date(e.end).getTime() - new Date(e.start).getTime()).toBe(3600000);
    });

    test('opening the page with only ?d= goes to that date, staying in the default view', async ({ page }) => {
      test.skip(phone(page), 'phones fold the date into a shorter title');
      await page.goto(`${H.APPS[app].path}?d=2026-11-03`);
      await H.settled(page, app);
      await expect(page.locator(app === 'sf' ? '.e-toolbar-item.e-date-range' : '[data-testid="current-date-range"]')).toContainText('November 2026');
    });

    test('claiming still completes when browser storage is blocked', async ({ page }) => {
      test.fixme(app === 'sf', 'PRODUCTION: app.js clearLocalStorage() is unguarded; with blocked storage the claim callback throws before the redirect and the page sits on the spinner.');
      await page.evaluate(() => {
        CalendarDataService.checkExists = (slug, taken, free) => free();
        CalendarDataService.createWithId = (slug, value, ok) => ok();   // the "server" accepts it
        Storage.prototype.removeItem = () => { throw new Error('storage blocked'); };
      });
      await page.locator('#slug, input[aria-label="Custom URL slug"]').locator('visible=true').first().fill('blocked-storage-test');
      await page.locator('button:has-text("Claim")').locator('visible=true').first().click();
      await page.waitForURL(/blocked-storage-test/, { timeout: 10000 });
    });

    test('claiming a taken URL name explains it and offers free alternatives', async ({ page }) => {
      // The existence check is stubbed so this never reads or writes the shared database:
      // only "taken-name" is taken, anything else is free (and would be created, so never claim one).
      await page.evaluate(() => {
        CalendarDataService.checkExists = (slug, taken, free) => (slug === 'taken-name' ? taken() : free());
      });
      await page.locator('#slug, input[aria-label="Custom URL slug"]').locator('visible=true').first().fill('taken-name');
      await page.locator('button:has-text("Claim")').locator('visible=true').first().click();
      await expect(page.locator('[data-testid="slug-taken"]')).toBeVisible({ timeout: 15000 });
      await expect(page.locator('[data-testid="slug-taken"]')).toContainText('is taken');
      await expect(page.locator('[data-testid="slug-taken"] .pc-slug-taken-option').first()).toBeVisible();
      expect((await H.savedEvents(page)).length).toBe(11);   // nothing was claimed or lost
    });

    test('the homepage draft keeps its events but offers a fresh URL name', async ({ page }) => {
      const shown = await page.locator('#slug, input[aria-label="Custom URL slug"]').locator('visible=true').first().inputValue();
      expect(shown).not.toBe('parity01');
    });
  });
}

// ---------------------------------------------------------------------------------------
// All-day events in the zone that exposes every rounding mistake: Auckland is UTC+13 in
// October. An all-day event must sit in the same month column in both apps, whichever form
// wrote it (Syncfusion: local midnight .. next local midnight; the old NativeCal form: ..
// 23:59:59.999), and one app's write must read back on the right day in the other.
// ---------------------------------------------------------------------------------------
test.describe('all-day events at UTC+13 (Pacific/Auckland)', () => {
  test.use({ locale: 'en-US', timezoneId: 'Pacific/Auckland' });

  // Oct 20 2026 in NZDT (UTC+13): local midnight is Oct 19 11:00Z.
  const SF_FORM = { title: 'NZ holiday', start: '2026-10-19T11:00:00.000Z', end: '2026-10-20T11:00:00.000Z', isAllDay: true, type: 2 };
  const OLD_NC_FORM = { title: 'NZ old form', start: '2026-10-20T11:00:00.000Z', end: '2026-10-21T10:59:59.999Z', isAllDay: true, type: 3 };

  /** Which day number the chip sits in (by the month cell its centre falls inside). */
  async function chipDay(page, app, title) {
    const chip = await H.event(page, app, title).boundingBox();
    const cx = chip.x + chip.width / 2, cy = chip.y + chip.height / 2;
    for (let d = 1; d <= 31; d++) {
      const box = await (await H.monthCell(page, app, d)).boundingBox();
      if (box && cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height) return d;
    }
    return null;
  }

  for (const app of ['sf', 'nc']) {
    test(`${H.APPS[app].label}: all-day events land on their own day, whichever form wrote them`, async ({ page }) => {
      test.skip(phone(page), 'desktop geometry');
      await H.openApp(page, app, { events: [SF_FORM, OLD_NC_FORM] });
      expect(await chipDay(page, app, 'NZ holiday')).toBe(20);
      expect(await chipDay(page, app, 'NZ old form')).toBe(21);
    });
  }

  for (const [from, to] of [['sf', 'nc'], ['nc', 'sf']]) {
    test(`an all-day event made in ${H.APPS[from].label} reads back on the same day in ${H.APPS[to].label}`, async ({ page, browser }) => {
      test.skip(phone(page), 'desktop geometry');
      await H.openApp(page, from, {});
      await press(page, await H.monthCell(page, from, 24));
      await page.locator(from === 'sf' ? '.e-quick-popup-wrapper.e-popup-open input.e-subject' : '[data-testid="quick-create-title"]').fill('Round trip');
      await page.locator(from === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-event-create' : '[data-testid="quick-create-save"]').click();
      await expect.poll(async () => (await H.savedByTitle(page, 'Round trip')).length).toBe(1);
      const [saved] = await H.savedByTitle(page, 'Round trip');
      // The stored form is identical no matter which app wrote it.
      expect(saved.start).toBe('2026-10-23T11:00:00.000Z');
      expect(saved.end).toBe('2026-10-24T11:00:00.000Z');

      const ctx = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/'), locale: 'en-US', timezoneId: 'Pacific/Auckland', viewport: { width: 1280, height: 800 } });
      const p2 = await ctx.newPage();
      await H.openApp(p2, to, { events: [{ title: 'Round trip', start: saved.start, end: saved.end, isAllDay: true }] });
      expect(await chipDay(p2, to, 'Round trip')).toBe(24);
      await ctx.close();
    });
  }
});

// ---------------------------------------------------------------------------------------
// "+N more" popup housekeeping (NativeCal): it must not outlive the state it describes.
// ---------------------------------------------------------------------------------------
test.describe('+N more popup closes', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(phone(page), 'desktop');
    await H.openApp(page, 'nc', {});
    await page.locator('[data-testid="more-events"]').first().click();
    await expect(page.locator('[data-testid="more-popup"]')).toBeVisible();
  });
  test('on Escape', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="more-popup"]')).toHaveCount(0);
  });
  test('when the view changes', async ({ page }) => {
    // Not by clicking (any outside click closes it already): the view can also change from code, e.g. a ?v= link or the opening-view setting.
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.$refs.cal.setView('Week'));
    await expect(page.locator('[data-testid="more-popup"]')).toHaveCount(0);
  });
  test('when the date changes', async ({ page }) => {
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.$refs.cal.step(1));
    await expect(page.locator('[data-testid="more-popup"]')).toHaveCount(0);
  });
});
