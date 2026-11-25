// @ts-check
/**
 * Phone alignment in the native calendar (320, 360, 390 and 430px wide): the editor sheet's icons sit on the middle of their
 * row's text, the date and time boxes hold their text, nothing scrolls sideways, and renaming the calendar keeps the name
 * where it was (same weight, same left edge as the heading it replaces). Measured, not eyeballed.
 * Needs `wrangler dev` on BASE_URL with LOCAL_NO_LIMITS (scripts/test-browser.sh).
 */
const { test, expect } = require('@playwright/test');

const BASE = process.env.BASE_URL || 'http://localhost:8787';
const iso = (s) => new Date(s).toISOString();
let n = 0;
async function seed(title) {
  const id = `npa-${Date.now().toString(36)}-${n++}-${Math.floor(Math.random() * 1e4)}`;
  const ev = { id: 'g', title: 'Game vs Lions', start: iso('2026-10-22T10:00:00-07:00'), end: iso('2026-10-22T11:00:00-07:00'), description: 'Bring water',
    repeat: '', recurrencerule: '', recurrenceID: null, recurrenceException: null, isAllDay: false, type: 1 };
  const res = await fetch(`${BASE}/cal/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, options: {}, events: [ev] }) });
  expect(res.status).toBe(201);
  return id;
}
async function open(browser, id, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: 'America/Los_Angeles', locale: 'en-US' });
  await ctx.addInitScript(() => { window.__TEST__ = true; });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${id}?backend=cf&cal=native&view=day&date=2026-10-22`);
  await page.waitForSelector('.nc.nc-editable', { timeout: 15_000 });
  return { ctx, page };
}

for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
  test(`phone ${w}px: the full editor's icons, date boxes and edges line up`, async ({ browser }) => {
    const { ctx, page } = await open(browser, await seed('Maple Street Soccer'), w, h);
    await page.locator('[data-testid="event-g"]').first().tap();
    await page.getByTestId('card-more').tap();
    await page.waitForSelector('.nk-card [data-testid="card-start-date"]');
    await page.waitForTimeout(500);   // the card's own entrance
    const m = await page.evaluate(() => {
      const card = document.querySelector('.nk-card'), cr = card.getBoundingClientRect();
      const mid = (el) => { const r = document.createRange(); r.selectNodeContents(el); const t = [...r.getClientRects()].find((x) => x.height > 4); return t ? t.top + t.height / 2 : null; };
      const repeatRow = [...card.querySelectorAll('.nk-row')].find((r) => r.querySelector('.nk-gi[title="Repeats"]'));
      const icon = repeatRow.querySelector('.nk-gi svg').getBoundingClientRect();
      const overflowing = [...card.querySelectorAll('.nk-tp, .nk-durb, .nk-cat, .nk-done, .nk-cancel')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
      const off = [...card.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.right > cr.right + 0.5 || r.left < cr.left - 0.5); }).map((b) => b.textContent.trim());
      return { repeatDy: (icon.top + icon.height / 2) - mid(repeatRow.querySelector('.nk-sel')), overflowing, off, hscroll: document.documentElement.scrollWidth,
        cardScrolls: card.scrollHeight - card.clientHeight };
    });
    expect(Math.abs(m.repeatDy), 'the Repeats icon is on the middle of its text').toBeLessThanOrEqual(1.5);
    expect(m.overflowing, 'no box clips its text').toEqual([]);
    expect(m.off, 'no button leaves the card').toEqual([]);
    expect(m.hscroll).toBeLessThanOrEqual(w);
    expect(m.cardScrolls, 'the whole card fits the sheet').toBeLessThanOrEqual(1);
    await ctx.close();
  });
}

for (const [w, h] of [[360, 640], [390, 844]]) {
  test(`phone ${w}px: renaming the calendar keeps the name's weight and left edge`, async ({ browser }) => {
    const { ctx, page } = await open(browser, await seed('Westside Youth Soccer League Fall 2026'), w, h);   // long: the heading fills its slot
    const h1 = page.locator('.pc-title-edit:visible').first();
    const before = await h1.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return { x: r.getBoundingClientRect().x, w: getComputedStyle(e).fontWeight }; });
    await h1.tap();
    const input = page.locator('input.pc-title-input');
    await expect(input).toBeVisible();
    const after = await input.evaluate((e) => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { x: r.x + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft), w: cs.fontWeight, fs: parseFloat(cs.fontSize) }; });
    expect(after.w).toBe(before.w);
    expect(after.fs, 'at least 16px so iOS does not zoom').toBeGreaterThanOrEqual(16);
    expect(Math.abs(after.x - before.x), 'the first letter stays put').toBeLessThanOrEqual(1);
    await ctx.close();
  });
}
