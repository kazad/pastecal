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

// ---- the calendar itself on a phone: thumb-sized targets and a toolbar title that fits --------------------------------
async function seedMany(title) {
  const id = `npa-${Date.now().toString(36)}-${n++}-${Math.floor(Math.random() * 1e4)}`;
  const mk = (i, day, h) => ({ id: `e${i}`, title: `Event ${i}`, start: iso(`2026-10-${day}T${h}:00:00-07:00`), end: iso(`2026-10-${day}T${h + 1}:00:00-07:00`), description: '', repeat: '', recurrencerule: '', recurrenceID: null, recurrenceException: null, isAllDay: true, type: 1 });
  const events = [1, 2, 3, 4, 5, 6].map((i) => mk(i, 22, 10));   // six all-day events on one day: "+N" in the month cell
  const res = await fetch(`${BASE}/cal/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, options: {}, events }) });
  expect(res.status).toBe(201);
  return id;
}
async function openView(browser, id, view, date, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: 'America/Los_Angeles', locale: 'en-US' });
  await ctx.addInitScript(() => { window.__TEST__ = true; });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${id}?backend=cf&cal=native&view=${view}&date=${date}`);
  await page.waitForSelector('.nc.nc-editable', { timeout: 15_000 });
  await page.waitForTimeout(400);
  return { ctx, page };
}

for (const [w, h] of [[320, 568], [390, 844]]) {
  test(`phone ${w}px: toolbar buttons, the +N link and footer links have 44px tap areas`, async ({ browser }) => {
    const { ctx, page } = await openView(browser, await seedMany('Maple Street Soccer'), 'month', '2026-10-22', w, h);
    const m = await page.evaluate(() => {
      // The tap area of a control = the box (and its ::after): probe 21px above and below its centre (sideways, neighbours overlap by design).
      const reach = (el) => { const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        return [[0, -21], [0, 21]].every(([dx, dy]) => { const t = document.elementFromPoint(cx + dx, cy + dy); return t && (t === el || el.contains(t)); }); };
      const q = (s) => document.querySelector(s);
      const more = q('[data-testid="more-events"]'), mr = more.getBoundingClientRect();
      const probe = document.elementFromPoint(mr.left + mr.width / 2, mr.top - 8);   // above the text: still the link
      const links = [...document.querySelectorAll('.pc-edit-footer > a')].map((a) => Math.round(a.getBoundingClientRect().height));
      const title = q('[data-testid="current-date-range"]').getBoundingClientRect();
      return { prev: reach(q('[data-testid="nav-prev"]')), next: reach(q('[data-testid="nav-next"]')), menu: reach(q('[data-testid="view-menu"]')),
        moreHit: !!(probe && (probe === more || more.contains(probe))), links, titleH: title.height, hscroll: document.documentElement.scrollWidth };
    });
    expect(m.prev, 'Previous reaches 44px').toBe(true);
    expect(m.next, 'Next reaches 44px').toBe(true);
    expect(m.menu, 'the view menu reaches 44px').toBe(true);
    expect(m.moreHit, 'the +N link has a hit area above its text').toBe(true);
    expect(Math.min(...m.links), 'footer links are 44px tall').toBeGreaterThanOrEqual(44);
    expect(m.titleH, 'the date title is 44px tall').toBeGreaterThanOrEqual(44);
    expect(m.hscroll).toBeLessThanOrEqual(w);
    await ctx.close();
  });
}

for (const [w, h] of [[320, 568], [360, 640], [390, 844]]) {
  test(`phone ${w}px: the toolbar title is never cut off ("Dec 27 - Jan 2, 2027", "Sep 23, 2026")`, async ({ browser }) => {
    const id = await seedMany('T');
    for (const [view, date] of [['week', '2026-12-30'], ['week', '2026-09-23'], ['day', '2026-09-23'], ['month', '2026-09-23']]) {
      const { ctx, page } = await openView(browser, id, view, date, w, h);
      const r = await page.evaluate(() => { const t = document.querySelector('[data-testid="current-date-range"]'); return { text: t.textContent.trim(), clipped: t.scrollWidth > t.clientWidth + 1 }; });
      expect(r.clipped, `${view} ${date}: "${r.text}" fits`).toBe(false);
      await ctx.close();
    }
  });
}

// ---- the "add by typing" dialog and Custom repeat on a phone: no iOS zoom, 44px fields, room for a whole date -------------
for (const [w, h] of [[320, 568], [360, 640], [390, 844]]) {
  test(`phone ${w}px: the add-by-typing dialog has 16px, 44px fields and room for "10/22/2026"`, async ({ browser }) => {
    const { ctx, page } = await openView(browser, await seedMany('T'), 'day', '2026-10-22', w, h);
    await page.getByRole('button', { name: /add event/i }).first().tap();
    await page.waitForSelector('.pc-qa-dialog .pc-qa-date');
    const m = await page.evaluate(() => {
      const f = [...document.querySelectorAll('.pc-qa-dialog input:not([type=checkbox]), .pc-qa-dialog textarea')].filter((e) => e.getBoundingClientRect().width);
      const dateW = Math.min(...[...document.querySelectorAll('.pc-qa-date')].map((e) => e.getBoundingClientRect().width));
      const btn = [...document.querySelectorAll('.pc-qa-dialog .pc-btn')].map((b) => b.getBoundingClientRect().height);
      const dlg = document.querySelector('.pc-qa-dialog').getBoundingClientRect();
      return { small: f.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length, short: f.filter((e) => e.tagName !== 'TEXTAREA' && e.getBoundingClientRect().height < 43.5).length,
        dateW, btnMin: Math.min(...btn), dlgRight: dlg.right, hscroll: document.documentElement.scrollWidth };
    });
    expect(m.small, 'no field under 16px (iOS zooms into it)').toBe(0);
    expect(m.short, 'every field is 44px tall').toBe(0);
    expect(m.dateW, 'the date box fits "10/22/2026" at 16px').toBeGreaterThanOrEqual(104);
    expect(m.btnMin, 'Cancel and Create are 44px tall').toBeGreaterThanOrEqual(43.5);
    expect(m.dlgRight).toBeLessThanOrEqual(w);
    expect(m.hscroll).toBeLessThanOrEqual(w);
    await ctx.close();
  });
}

test('phone 390px: Custom repeat has 44px boxes and day circles with a 44px tap area', async ({ browser }) => {
  const { ctx, page } = await open(browser, await seed('Maple Street Soccer'), 390, 844);
  await page.locator('[data-testid="event-g"]').first().tap();
  await page.getByTestId('card-more').tap();
  await page.waitForSelector('.nk-card [data-testid="card-start-date"]');
  await page.locator('.nk-row:has(.nk-gi[title="Repeats"]) .nk-sel').tap();
  await page.getByText('Custom…').first().tap();
  await page.waitForSelector('[data-testid="custom-interval"]');
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const day = q('[data-testid="custom-day-2"]'), r = day.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const hit = (dy) => { const t = document.elementFromPoint(cx, cy + dy); return !!t && (t === day || day.contains(t)); };
    return { interval: q('[data-testid="custom-interval"]').getBoundingClientRect().height, unit: q('[data-testid="custom-unit"]').getBoundingClientRect().height,
      font: parseFloat(getComputedStyle(q('[data-testid="custom-interval"]')).fontSize), dayReach: hit(-20) && hit(20), hscroll: document.documentElement.scrollWidth };
  });
  expect(m.interval).toBeGreaterThanOrEqual(43.5);
  expect(m.unit).toBeGreaterThanOrEqual(43.5);
  expect(m.font).toBeGreaterThanOrEqual(16);
  expect(m.dayReach, 'a day circle is tappable 20px above and below its centre').toBe(true);
  expect(m.hscroll).toBeLessThanOrEqual(390);
  await ctx.close();
});
