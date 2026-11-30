const { chromium } = require('@playwright/test');
const f = require('./fixtures');
(async () => {
  const browser = await chromium.launch({ args: f.LAUNCH_ARGS });
  for (const [n, p] of [['sf', '/aud-syn-phone-en'], ['native', '/beta/aud-nat-phone-en']]) {
    const { page } = await f.newPage(browser, { mobile: true });
    await page.clock.install({ time: new Date('2026-10-24T12:00:00-04:00') });
    await page.goto(f.BASE + p); await page.waitForTimeout(2500);
    const btns = await page.locator('button:visible, [role=button]:visible').evaluateAll(els => els.slice(0, 25).map(e => (e.getAttribute('aria-label') || e.innerText || e.title || e.dataset.testid || '').trim().slice(0, 30)));
    console.log(n, JSON.stringify(btns));
    const menu = page.locator('[data-testid="mobile-header"] button').last();
    await menu.tap().catch(e => console.log('tap fail', e.message.split('\n')[0]));
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.OUT}/phone-menu-${n}.png` });
  }
  await browser.close();
})();
