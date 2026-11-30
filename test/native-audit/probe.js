const { chromium } = require('@playwright/test');
const f = require('./fixtures');
(async () => {
  const browser = await chromium.launch({ args: f.LAUNCH_ARGS });
  const { page } = await f.newPage(browser, {});
  await page.goto(f.BASE + '/audit-native-a');
  await page.locator('.e-appointment').first().waitFor();
  console.log(await page.locator('.e-schedule-toolbar').evaluate(e => [...e.querySelectorAll('.e-toolbar-item')].map(i => i.className + ' | ' + i.textContent.trim()).join('\n')));
  await page.getByRole('button', { name: 'Week', exact: true }).first().click().catch(e => console.log('week btn', e.message.split('\n')[0]));
  await page.waitForTimeout(800);
  console.log('cells', await page.locator('.e-work-cells').count(), await page.locator('.e-date-header-wrap').first().innerText().catch(() => ''));
  await browser.close();
})();
