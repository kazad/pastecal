const { chromium } = require('@playwright/test');
const f = require('./fixtures');
const OUT = process.env.OUT;
(async () => {
  const browser = await chromium.launch({ args: f.LAUNCH_ARGS });
  for (const [name, path] of [['sf', '/audit-native-a'], ['native', '/nativecal/audit-native-a'], ['beta', '/beta/audit-native-a']]) {
    const { page, errors, blocked, ctx } = await f.newPage(browser, {});
    const t0 = Date.now();
    await page.goto(f.BASE + path);
    const sel = name === 'sf' ? '.e-appointment' : 'text=Lunch with Sam';
    try { await page.locator(sel).first().waitFor({ timeout: 15000 }); } catch (e) { console.log(name, 'no event visible', e.message.split('\n')[0]); }
    console.log(name, 'first event visible ms', Date.now() - t0, 'url', page.url());
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/00-${name}-month-desktop.png` });
    console.log(name, 'errors', errors.slice(0, 5), 'blocked', [...new Set(blocked)]);
    await ctx.close();
  }
  await browser.close();
})();
