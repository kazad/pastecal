// @ts-check
/**
 * History parity: Recent changes (read from /history, restore what was deleted or edited),
 * what changed since your last visit, Cmd/Ctrl+Z, and the local backup of an edited calendar.
 * The server is the in-memory fake store (see fake-store.js); /history rows are injected through
 * CalendarDataService.loadUndoEntries, the hook production reads them through.
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-history
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles', viewport: { width: 1280, height: 800 } });
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;
// The viewport override above keeps a phone project's touch emulation, which changes both editors: desktop flows only.
test.beforeEach(({ isMobile }) => { test.skip(isMobile, 'desktop flows'); });

const row = (id, title, start, end, extra = {}) => ({
  id, title, description: '', repeat: '', recurrencerule: '', start, end, type: 1,
  recurrenceID: null, recurrenceException: null, isAllDay: false, ...extra,
});
// The clock is Oct 14 2026 10:30 LA (17:30Z).
const cal = () => ({
  id: 'fakecal', title: 'Fake Calendar', lastEditedAt: Date.parse('2026-10-14T16:30:00.000Z'),
  options: { notes: '', defaultView: 'month' },
  events: [
    row('d1', 'Dentist', '2026-10-14T21:00:00.000Z', '2026-10-14T22:00:00.000Z', { type: 2 }),
    row('c1', 'Conference', '2026-10-20T07:00:00.000Z', '2026-10-23T07:00:00.000Z', { type: 3, isAllDay: true }),
  ],
});
const GONE = row('gone1', 'Old lunch', '2026-10-15T19:00:00.000Z', '2026-10-15T20:00:00.000Z', { type: 4 });
const history = () => ([
  { key: 'h2', agoMs: 3600000, removed: 1, removedEvents: [GONE], writer: 'someone-else' },
  { key: 'h1', agoMs: 5 * 86400000, kind: 'added', addedEvents: [row('c1', 'Conference', '2026-10-20T07:00:00.000Z', '2026-10-23T07:00:00.000Z', { type: 3, isAllDay: true })], writer: 'someone-else' },
]);

for (const app of ['sf', 'nc']) {
  test.describe(`history: ${H.APPS[app].label}`, () => {
    test.beforeEach(({ page }) => { test.skip(phone(page), 'desktop flows'); });
    const dialog = (page) => page.locator('#recent-changes-title').locator('xpath=ancestor::div[contains(@class,"pc-modal")][1]');

    test('the "Edited ... ago" link opens Recent changes, and Restore puts a deleted event back on the server', async ({ page }) => {
      const fake = await H.openFake(page, app, cal(), { history: history() });
      await page.locator('[data-testid="last-edit-link"]').click();
      await expect(page.locator('#recent-changes-title')).toBeVisible();
      await expect(dialog(page)).toContainText('Old lunch');
      expect((await fake.events(page)).map((e) => e.title)).not.toContain('Old lunch');
      await dialog(page).getByRole('button', { name: /Restore event/ }).first().click();
      await expect.poll(async () => (await fake.events(page)).map((e) => e.id), { timeout: 8000 }).toContain('gone1');
      const back = (await fake.events(page)).find((e) => e.id === 'gone1');
      expect(back.title).toBe('Old lunch');
      expect(back.start).toBe('2026-10-15T19:00:00.000Z');
      expect((await fake.events(page)).length).toBe(3);    // the others are untouched
    });

    test('changes since your last visit are counted and badged', async ({ page }) => {
      await page.clock.setFixedTime(new Date(H.NOW));   // before the seed below reads Date.now()
      await page.addInitScript(() => {
        // This browser last opened the calendar two days before the (fixed) clock.
        try { localStorage.setItem('recentCalendars', JSON.stringify([{ id: 'fakecal', title: 'Fake Calendar', lastVisited: Date.now() - 2 * 86400000, visitCount: 2 }])); } catch (e) { /* blocked */ }
      });
      await H.openFake(page, app, cal(), { history: history() });
      await page.locator('[data-testid="last-edit-link"]').click();
      await expect(dialog(page)).toContainText('1 change since you were last here');
      await expect(dialog(page)).toContainText('1 new');
    });

    test('a first visit has nothing flagged as new', async ({ page }) => {
      await H.openFake(page, app, cal(), { history: history() });
      await page.locator('[data-testid="last-edit-link"]').click();
      await expect(dialog(page)).not.toContainText('since you were last here');
      await expect(dialog(page)).not.toContainText(' new');
    });

    test('editing an existing calendar keeps a local backup of its last good state (last three calendars)', async ({ page }) => {
      await H.openFake(page, app, cal());
      await (await H.monthCell(page, app, 24)).click();
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open input.e-subject' : '[data-testid="quick-create-title"]').fill('Backed up');
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-event-create' : '[data-testid="quick-create-save"]').click();
      await expect.poll(async () => page.evaluate(() => {
        const b = JSON.parse(localStorage.getItem('pastecal_backup_fakecal') || 'null');
        return b ? b.events.map((e) => e.title).sort() : [];
      })).toEqual(['Backed up', 'Conference', 'Dentist']);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pastecal_backup_index')))).toContain('pastecal_backup_fakecal');
    });

    test('a backup of a calendar that has events is never overwritten by an empty one', async ({ page }) => {
      await H.openFake(page, app, cal());
      const kept = await page.evaluate(() => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        vm.saveLocalBackup();
        const before = localStorage.getItem('pastecal_backup_fakecal');
        vm.calendar.events = [];
        vm.saveLocalBackup();
        return [JSON.parse(before).events.length, JSON.parse(localStorage.getItem('pastecal_backup_fakecal')).events.length];
      });
      expect(kept).toEqual([2, 2]);
    });
  });
}

// Cmd/Ctrl+Z through the store: NativeCal only. In the Syncfusion app the shortcut is dead once any
// of its dialogs has been opened (see the fixme in nativecal-parity.spec.js).
test('Cmd/Ctrl+Z takes back the last edit and the server gets the old title again', async ({ page }) => {
  const fake = await H.openFake(page, 'nc', cal());
  await H.setView(page, 'nc', 'Week');
  await H.openEditorFor(page, 'nc', 'Dentist');
  await page.locator('[data-testid="editor-title"]').fill('Dentist (renamed)');
  await H.saveEditor(page, 'nc');
  await expect.poll(async () => (await fake.events(page)).map((e) => e.title), { timeout: 8000 }).toContain('Dentist (renamed)');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect.poll(async () => (await fake.events(page)).map((e) => e.title), { timeout: 8000 }).toContain('Dentist');
  expect((await fake.events(page)).length).toBe(2);
});

test('Cmd/Ctrl+Z does nothing while typing in a field (it still means "undo my text")', async ({ page }) => {
  const fake = await H.openFake(page, 'nc', cal());
  await H.setView(page, 'nc', 'Week');
  await H.openEditorFor(page, 'nc', 'Dentist');
  await page.locator('[data-testid="editor-title"]').fill('Dentist (renamed)');
  await H.saveEditor(page, 'nc');
  await expect.poll(async () => (await fake.events(page)).map((e) => e.title), { timeout: 8000 }).toContain('Dentist (renamed)');
  await page.locator('[aria-label="Search events"]').click();
  await page.locator('input[placeholder*="earch" i]:visible').first().focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await page.waitForTimeout(500);
  expect((await fake.events(page)).map((e) => e.title)).toContain('Dentist (renamed)');
});
