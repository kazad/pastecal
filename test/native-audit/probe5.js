const { chromium } = require('@playwright/test');
const f = require('./fixtures');
(async () => {
  const browser = await chromium.launch({ args: f.LAUNCH_ARGS });
  const { page } = await f.newPage(browser, {});
  await page.clock.install({ time: new Date('2026-10-24T12:00:00-04:00') });
  await page.goto(f.BASE + '/beta/aud-probe'); await page.waitForTimeout(2000);
  await page.locator('.nc-views [data-testid="view-Week"]').click(); await page.waitForTimeout(500);
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-testid="nav-next"]').click(); await page.waitForTimeout(600);
    console.log(await page.locator('[data-testid="current-date-range"]').innerText(), await page.locator('.nc-timed', { hasText: 'Ten oclock' }).count());
  }
  await browser.close();
})();
