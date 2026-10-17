// @ts-check
/**
 * The first-run welcome dock: shown once to someone who has never been here and lands on the
 * homepage; never to someone arriving on a shared link or who has visited before; gone for good
 * once dismissed.
 *
 *   BASE_URL=http://localhost:8020 npx playwright test -c playwright.journeys.config.js nativecal-parity-welcome
 */
const base = require('@playwright/test');
const H = require('./parity-helpers');

const { test, expect } = base;
test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

for (const app of ['sf', 'nc']) {
  test.describe(`welcome dock: ${H.APPS[app].label}`, () => {
    const dock = (page) => page.locator('[data-testid="welcome-dock"]');

    test('a brand-new visitor on the homepage sees it, and "Got it" dismisses it for good', async ({ page }) => {
      await H.openApp(page, app, { welcome: true });
      await expect(dock(page)).toBeVisible();
      await expect(dock(page)).toContainText('Shared calendars that just work');
      await page.locator('[data-testid="welcome-dock-dismiss"]').click();
      await expect(dock(page)).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem('pastecal_welcome_seen'))).toBe('1');
      await page.reload();
      await H.settled(page, app);
      await expect(dock(page)).toHaveCount(0);
    });

    test('"See how it works" opens the help panel and dismisses the dock', async ({ page }) => {
      test.skip((page.viewportSize()?.width || 1280) < 768, 'desktop header');
      await H.openApp(page, app, { welcome: true });
      await page.locator('[data-testid="welcome-dock-help"]').click();
      await expect(dock(page)).toHaveCount(0);
      await expect(page.getByText('How do I share a calendar?')).toBeVisible();
    });

    test('someone who has opened a calendar before is not pitched', async ({ page }) => {
      await page.addInitScript(() => {
        try { localStorage.setItem('recentCalendars', JSON.stringify([{ id: 'somewhere', title: 'Somewhere', lastVisited: new Date().toISOString(), visitCount: 1 }])); } catch (e) { /* blocked */ }
      });
      await H.openApp(page, app, { welcome: true });
      await page.waitForTimeout(500);
      await expect(dock(page)).toHaveCount(0);
    });

    test('a shared-link visitor (a named calendar) is not pitched', async ({ page }) => {
      await H.openFake(page, app, { id: 'fakecal', title: 'Fake', options: { defaultView: 'month' }, events: [{ id: 'd1', title: 'Dentist', description: '', repeat: '', recurrencerule: '', start: '2026-10-14T21:00:00.000Z', end: '2026-10-14T22:00:00.000Z', type: 1, recurrenceID: null, recurrenceException: null, isAllDay: false }] }, { welcome: true });
      await page.waitForTimeout(500);
      await expect(dock(page)).toHaveCount(0);
    });
  });
}
