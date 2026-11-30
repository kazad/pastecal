const { chromium } = require('@playwright/test');
const f = require('./fixtures');
(async () => {
  const browser = await chromium.launch({ args: f.LAUNCH_ARGS });
  await f.reset('aud-probe', f.baseEvents());
  const { page } = await f.newPage(browser, {});
  await page.clock.install({ time: new Date('2026-10-24T12:00:00-04:00') });
  await page.goto(f.BASE + '/aud-probe');
  await page.locator('.e-appointment').first().waitFor();
  await page.locator('.e-toolbar-item.e-views.e-week').click(); await page.waitForTimeout(800);
  const ev = page.locator('.e-appointment', { hasText: 'Dentist' }).first();
  await ev.scrollIntoViewIfNeeded();
  const b = await ev.boundingBox();
  const cells = await page.evaluate(() => [...document.querySelectorAll('.e-work-cells')].slice(0, 3).map(c => c.getBoundingClientRect().height));
  console.log('box', b, 'cell heights', cells);
  await page.mouse.move(b.x + b.width / 2, b.y + 8); await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.mouse.move(b.x + b.width / 2, b.y + 8 + (cells[0] * 2 * i) / 20); await page.waitForTimeout(30); }
  await page.screenshot({ path: process.env.OUT + '/probe-sf-drag-mid.png' });
  await page.mouse.up(); await page.waitForTimeout(2500);
  const e = (await f.getCal('aud-probe')).calendar.events.find(x => x.title === 'Dentist');
  console.log('after', e.start, e.end);
  await browser.close();
})();
