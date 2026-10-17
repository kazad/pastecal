// @ts-check
/**
 * Parity journeys that go through CalendarDataService for real (subscribe, the merge
 * transaction, the write journal, pagehide flush) against a FAKE in-memory store, never the
 * shared database. They assert on what the "server" holds afterwards. See fake-store.js.
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-sync
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;

// LA is UTC-7 in October: local times as ISO instants.
const row = (id, title, start, end, extra = {}) => ({
  id, title, description: '', repeat: '', recurrencerule: '', start, end, type: 1,
  recurrenceID: null, recurrenceException: null, isAllDay: false, ...extra,
});
const cal = (options = {}) => ({
  id: 'fakecal', title: 'Fake Calendar', options: { notes: '', defaultView: 'month', ...options },
  events: [
    row('d1', 'Dentist', '2026-10-14T21:00:00.000Z', '2026-10-14T22:00:00.000Z', { type: 2 }),
    row('c1', 'Conference', '2026-10-20T07:00:00.000Z', '2026-10-23T07:00:00.000Z', { type: 3, isAllDay: true }),
  ],
});

for (const app of ['sf', 'nc']) {
  test.describe(`sync: ${H.APPS[app].label}`, () => {
    test.beforeEach(({ page }) => { test.skip(phone(page), 'desktop flows; phones are covered in nativecal-parity.spec.js'); });

    const addViaQuickCreate = async (page, day, title) => {
      await (await H.monthCell(page, app, day)).click();
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open input.e-subject' : '[data-testid="quick-create-title"]').fill(title);
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-event-create' : '[data-testid="quick-create-save"]').click();
    };

    test('a quick-add is merged into the server calendar and the other rows are left alone', async ({ page }) => {
      const fake = await H.openFake(page, app, cal());
      await addViaQuickCreate(page, 24, 'Added here');
      await expect.poll(async () => (await fake.events(page)).length, { timeout: 8000 }).toBe(3);
      const rows = await fake.events(page);
      const mine = rows.find((e) => e.title === 'Added here');
      expect(mine.isAllDay).toBe(true);
      expect(new Date(mine.start).getTime()).toBe(Date.parse('2026-10-24T07:00:00.000Z'));
      expect(new Date(mine.end).getTime()).toBe(Date.parse('2026-10-25T07:00:00.000Z'));
      const dentist = rows.find((e) => e.id === 'd1');
      expect(dentist.start).toBe('2026-10-14T21:00:00.000Z');
      expect(dentist.end).toBe('2026-10-14T22:00:00.000Z');
      expect(rows.find((e) => e.id === 'c1').end).toBe('2026-10-23T07:00:00.000Z');
      expect((await fake.node(page)).title).toBe('Fake Calendar');
    });

    test('a change someone else made meanwhile survives our save (three-way merge)', async ({ page }) => {
      const fake = await H.openFake(page, app, cal());
      // Another person adds an event on the server while this tab is open.
      await page.evaluate(() => {
        const n = window.__fake.nodes.fakecal;
        const events = (Array.isArray(n.events) ? n.events : Object.values(n.events)).concat([{
          id: 'other1', title: 'From someone else', description: '', repeat: '', recurrencerule: '',
          start: '2026-10-16T17:00:00.000Z', end: '2026-10-16T18:00:00.000Z', type: 4,
          recurrenceID: null, recurrenceException: null, isAllDay: false }]);
        window.__fake.root.child('fakecal').update({ events });
      });
      await expect(H.event(page, app, 'From someone else')).toBeVisible();
      await addViaQuickCreate(page, 24, 'Mine');
      await expect.poll(async () => (await fake.events(page)).map((e) => e.title).sort(), { timeout: 8000 })
        .toEqual(['Conference', 'Dentist', 'From someone else', 'Mine']);
    });

    test('deleting an event removes it from the server and keeps the rest', async ({ page }) => {
      const fake = await H.openFake(page, app, cal());
      await H.setView(page, app, 'Week');
      await H.pressDeleteFor(page, app, 'Dentist');
      await H.confirmButton(page, app, 'DELETE');
      await expect.poll(async () => (await fake.events(page)).map((e) => e.title), { timeout: 8000 }).toEqual(['Conference']);
    });

    test('pagehide sends the pending write at once (no 500 ms debounce window)', async ({ page }) => {
      const fake = await H.openFake(page, app, cal());
      const sent = await page.evaluate(async () => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        vm.calendar.setEvents([...vm.calendar.events, new Event({ title: 'Last second', start: '2026-10-16T17:00:00.000Z', end: '2026-10-16T18:00:00.000Z' })]);
        await vm.$nextTick();
        window.dispatchEvent(new CustomEvent('pagehide'));
        const n = window.__fake.nodes.fakecal;
        return (Array.isArray(n.events) ? n.events : Object.values(n.events)).some((e) => e.title === 'Last second');
      });
      expect(sent).toBe(true);
      expect((await fake.events(page)).length).toBe(3);
    });

    test('a tab going to the background sends the pending write at once', async ({ page }) => {
      const fake = await H.openFake(page, app, cal());
      const sent = await page.evaluate(async () => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        vm.calendar.setEvents([...vm.calendar.events, new Event({ title: 'Backgrounded', start: '2026-10-16T17:00:00.000Z', end: '2026-10-16T18:00:00.000Z' })]);
        await vm.$nextTick();
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new CustomEvent('visibilitychange'));
        const n = window.__fake.nodes.fakecal;
        return (Array.isArray(n.events) ? n.events : Object.values(n.events)).some((e) => e.title === 'Backgrounded');
      });
      expect(sent).toBe(true);
      expect((await fake.events(page)).length).toBe(3);
    });

    test('subscribe buttons hand out the read-only feed, never the editable one', async ({ page }) => {
      await H.openFake(page, app, cal({ publicViewId: 'readonly1' }));
      await page.locator('[data-testid="share-pill-more"]').locator('visible=true').first().click();
      const webcal = page.locator('[data-testid="subscribe-webcal"]');
      await expect(webcal).toBeVisible();
      const hrefs = await page.locator('[data-testid^="subscribe-"]').evaluateAll((els) => els.map((e) => decodeURIComponent(e.getAttribute('href'))));
      expect(hrefs.length).toBe(4);
      for (const h of hrefs) {
        expect(h).toContain('/view/readonly1.ics');
        expect(h).not.toContain('fakecal.ics');
      }
    });

    test('with no read-only link yet there are no subscribe buttons that could leak the edit link', async ({ page }) => {
      test.fixme(app === 'sf', 'PRODUCTION: app.js getSubscribeICSURL falls back to the EDITABLE feed, so the Google/Outlook/Apple buttons can hand the secret edit link to third parties when a calendar has no read-only link.');
      await H.openFake(page, app, cal());
      await page.locator('[data-testid="share-pill-more"]').locator('visible=true').first().click();
      await expect(page.locator('[data-testid="subscribe-webcal"]')).toHaveCount(0);
      expect(await page.locator('[data-testid^="subscribe-"]').count()).toBe(0);
    });
  });
}
