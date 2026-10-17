// @ts-check
/**
 * Analytics parity: the events the production (Syncfusion) app sends for a flow must also be
 * sent by NativeCal, through the same Analytics seam (public/utils/analytics.js). Events are
 * captured by wrapping Analytics.track in the page, so nothing leaves the machine and the shared
 * database is never touched (the existing-calendar journeys use the in-memory store).
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-analytics
 *
 * The /api/collect transport journey needs the analytics.js that has the HTTP collector switched
 * on; set ANALYTICS_JS to its path (default: the main checkout's working tree).
 */
const fs = require('fs');
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });
const phone = (page) => (page.viewportSize()?.width || 1280) < 768;

const MAIN_ANALYTICS = process.env.ANALYTICS_JS || '/Users/kazad/Dropbox/computer/Projects/pastecal/public/utils/analytics.js';

/** Record every Analytics.track call as window.__ev = [{ n, p }]. */
async function watchAnalytics(page, { replaceWith } = {}) {
  await page.route(/\/utils\/analytics\.js/, async (route) => {
    const res = await route.fetch();
    let body = replaceWith ? fs.readFileSync(replaceWith, 'utf8') : await res.text();
    body += `
;(function () {
  window.__ev = [];
  const t = Analytics.track.bind(Analytics);
  Analytics.track = function (n, p) { window.__ev.push({ n, p: p || {} }); return t(n, p); };
})();`;
    await route.fulfill({ response: res, body });
  });
}
const sent = (page) => page.evaluate(() => window.__ev.map((e) => e.n));
const find = (page, name) => page.evaluate((n) => window.__ev.filter((e) => e.n === n).map((e) => e.p), name);
const vmOf = (page) => page.evaluateHandle(() => document.querySelector('#app')._vnode.component.proxy);

const row = (id, title, start, end, extra = {}) => ({
  id, title, description: '', repeat: '', recurrencerule: '', start, end, type: 1,
  recurrenceID: null, recurrenceException: null, isAllDay: false, ...extra,
});
const fakeCal = () => ({
  id: 'fakecal', title: 'Fake Calendar', options: { notes: '', defaultView: 'month', publicViewId: 'readonly1' },
  events: [row('d1', 'Dentist', '2026-10-14T21:00:00.000Z', '2026-10-14T22:00:00.000Z', { type: 2 })],
});

for (const app of ['sf', 'nc']) {
  test.describe(`analytics: ${H.APPS[app].label}`, () => {
    test.beforeEach(({ page }) => { test.skip(phone(page), 'desktop flows'); });

    test('the homepage reports that the claim bar was shown', async ({ page }) => {
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      await expect.poll(() => sent(page)).toContain('slug_prompt_shown');
      expect((await find(page, 'slug_prompt_shown'))[0].where).toBe('homepage_bar');
    });

    test('adding an event from the grid reports event_added(grid), from +Event reports quick_add', async ({ page }) => {
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      await (await H.monthCell(page, app, 24)).click();
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open input.e-subject' : '[data-testid="quick-create-title"]').fill('Analytics one');
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-event-create' : '[data-testid="quick-create-save"]').click();
      await expect.poll(async () => (await find(page, 'event_added')).map((p) => p.source)).toContain('grid');
      await page.waitForTimeout(400);
      expect((await find(page, 'event_added')).filter((p) => p.source === 'grid').length).toBe(1);   // counted once

      await page.locator('button:has-text("+Event"), [aria-label="Quick add event"]').locator('visible=true').first().click();
      await page.locator('textarea').locator('visible=true').first().fill('Analytics two on Oct 20 at 12pm');
      await page.getByRole('button', { name: 'Create' }).click();
      await expect.poll(async () => (await find(page, 'event_added')).map((p) => p.source)).toContain('quick_add');
    });

    test('settings, notes and category features are reported as feature_used', async ({ page }) => {
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      // notes: counted when the panel closes with content in it
      await page.getByText('Notes', { exact: true }).locator('visible=true').first().click();
      await page.locator('textarea').locator('visible=true').first().fill('Remember the milk');
      await page.getByText('Notes', { exact: true }).locator('visible=true').first().click();
      // settings: change the first-day select
      await page.locator('[data-testid="settings-button-desktop"]').click();
      await page.locator('select').first().selectOption('1');
      // add a category
      await page.locator('[data-testid="add-category"]').click();
      await expect.poll(async () => (await find(page, 'feature_used')).map((p) => p.feature)).toEqual(expect.arrayContaining(['notes', 'settings', 'category_added']));
    });

    test('picking an event color in the editor is feature_used(event_type)', async ({ page }) => {
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      await H.setView(page, app, 'Week');
      await H.openEditorFor(page, app, 'Dentist');
      if (app === 'sf') {
        await page.locator('.e-schedule-dialog .custom-field-row-color .e-dropdown-btn').click();
        await page.locator('.e-dropdown-popup.e-popup-open li').nth(2).click();
      } else {
        await page.locator('[data-testid="editor-color"]').click();
        await page.locator('[data-testid="editor-color-3"]').click();
      }
      await expect.poll(async () => (await find(page, 'feature_used')).map((p) => p.feature)).toContain('event_type');
    });

    test('closing the editor without saving reports editor_abandoned; saving does not', async ({ page }) => {
      test.fixme(app === 'sf', 'editor_abandoned is in the main checkout\'s working tree (app.js popupClose + analytics.js editorAbandoned), not on this branch');
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      await H.setView(page, app, 'Week');
      await H.openEditorFor(page, app, 'Dentist');
      await page.keyboard.press('Escape');
      await expect.poll(() => sent(page)).toContain('editor_abandoned');
      await page.evaluate(() => { window.__ev.length = 0; });
      await H.openEditorFor(page, app, 'Dentist');
      await H.saveEditor(page, app);
      await page.waitForTimeout(600);
      expect(await sent(page)).not.toContain('editor_abandoned');
    });

    test('an uncaught error is reported as js_error without the page breaking', async ({ page }) => {
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      // A real page script: an error thrown inside evaluate() never reaches the page's error event.
      await page.evaluate(() => {
        const el = document.createElement('script');
        el.textContent = "throw new Error('boom-analytics');";
        document.head.appendChild(el);
      });
      await expect.poll(async () => (await find(page, 'js_error')).map((p) => p.message || '')).toEqual(expect.arrayContaining([expect.stringContaining('boom-analytics')]));
    });

    test('claiming a taken name reports slug_claim_failed and the alternatives shown', async ({ page }) => {
      await watchAnalytics(page);
      await H.openApp(page, app, {});
      await page.evaluate(() => { CalendarDataService.checkExists = (slug, taken, free) => (slug === 'taken-name' ? taken() : free()); });
      await page.locator('#slug').locator('visible=true').first().fill('taken-name');
      await page.locator('button:has-text("Claim")').locator('visible=true').first().click();
      await expect.poll(() => sent(page)).toEqual(expect.arrayContaining(['slug_claim_failed', 'slug_suggestion_shown']));
    });

    test('an existing calendar reports calendars_owned, sync_shape, and calendar_shared(pill)', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await watchAnalytics(page);
      await H.openFake(page, app, fakeCal());
      await expect.poll(() => sent(page)).toContain('calendars_owned');
      await (await H.monthCell(page, app, 24)).click();
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open input.e-subject' : '[data-testid="quick-create-title"]').fill('Shape me');
      await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-event-create' : '[data-testid="quick-create-save"]').click();
      await expect.poll(() => sent(page), { timeout: 8000 }).toContain('sync_shape');
      await page.locator('[data-testid="share-pill-more"]').locator('visible=true').first().evaluate((el) => el.parentElement.click());
      await expect.poll(async () => (await find(page, 'calendar_shared')).map((p) => p.method)).toContain('pill');
    });

    test('a calendar opened before is a calendar_returned', async ({ page }) => {
      await watchAnalytics(page);
      await page.addInitScript(() => {
        try { localStorage.setItem('recentCalendars', JSON.stringify([{ id: 'fakecal', title: 'Fake Calendar', lastVisited: Date.now() - 86400000, visitCount: 3 }])); } catch (e) { /* blocked */ }
      });
      await H.openFake(page, app, fakeCal());
      await expect.poll(() => sent(page)).toContain('calendar_returned');
    });
  });
}

// ---------------------------------------------------------------------------------------
// Transport: with the HTTP collector on, a native page posts to /api/collect and each event
// carries its path, which is what tags it as NativeCal ("/nativecal/...") on the server.
// ---------------------------------------------------------------------------------------
for (const app of ['sf', 'nc']) {
  test(`${H.APPS[app].label}: events are posted to /api/collect with the page path`, async ({ page }) => {
    test.skip(phone(page), 'desktop');
    test.skip(!fs.existsSync(MAIN_ANALYTICS), 'needs the analytics.js with the HTTP collector (set ANALYTICS_JS)');
    const posts = [];
    await page.route('**/api/collect', async (route) => {
      try { posts.push(route.request().postDataJSON()); } catch (e) { /* not JSON */ }
      await route.fulfill({ status: 204, body: '' });
    });
    await watchAnalytics(page, { replaceWith: MAIN_ANALYTICS });
    await H.openApp(page, app, {});
    await (await H.monthCell(page, app, 24)).click();
    await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open input.e-subject' : '[data-testid="quick-create-title"]').fill('Collected');
    await page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-event-create' : '[data-testid="quick-create-save"]').click();
    await expect.poll(async () => (await find(page, 'event_added')).length).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await page.evaluate(() => Analytics.flush());
    await expect.poll(() => posts.flatMap((b) => b.events || []).map((e) => e.name)).toContain('event_added');
    const events = posts.flatMap((b) => b.events || []);
    const added = events.find((e) => e.name === 'event_added');
    // The first event of a session also says how long the first minute took.
    expect(events.some((e) => e.params && typeof e.params.first_event_seconds === 'number')).toBe(true);
    if (app === 'nc') expect(added.path.startsWith('/nativecal')).toBe(true);
    else expect(added.path.startsWith('/nativecal')).toBe(false);
  });
}
