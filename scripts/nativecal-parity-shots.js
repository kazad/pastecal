// Side-by-side screenshots of the Syncfusion app and NativeCal, same viewport, same data,
// same clock. Output: snapshots/nativecal-parity/<profile>/<screen>-{syncfusion,native}.png
//
//   BASE_URL=http://localhost:8020 node scripts/nativecal-parity-shots.js [profile] [screen...]
//
// Profiles: desktop-en (1280x800), desktop-en-dark, desktop-fr, phone-en, phone-en-dark.
const { chromium } = require('@playwright/test');
const fs = require('fs');
const H = require('../test/journeys/parity-helpers');

const BASE = process.env.BASE_URL || 'http://localhost:8020';
const OUT = 'snapshots/nativecal-parity';

const PROFILES = {
  'desktop-en': { viewport: { width: 1280, height: 800 }, locale: 'en-US', timezoneId: 'America/Los_Angeles', colorScheme: 'light', settings: { ...H.EN_SETTINGS } },
  'desktop-en-dark': { viewport: { width: 1280, height: 800 }, locale: 'en-US', timezoneId: 'America/Los_Angeles', colorScheme: 'dark', settings: { ...H.EN_SETTINGS, darkMode: 'dark' } },
  'desktop-fr': { viewport: { width: 1280, height: 800 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: 'light', settings: null },
  'phone-en': { viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'America/Los_Angeles', colorScheme: 'light', settings: { ...H.EN_SETTINGS }, mobile: true },
  'phone-en-dark': { viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'America/Los_Angeles', colorScheme: 'dark', settings: { ...H.EN_SETTINGS, darkMode: 'dark' }, mobile: true },
};

const phone = (p) => (p.viewportSize().width < 768);
const tap = (p, loc) => (phone(p) ? loc.tap() : loc.click());
const wait = (p, ms = 500) => p.waitForTimeout(ms);

// Screens: each is a function (page, app) that puts the app in the state to photograph.
const SCREENS = {
  'month': async () => {},
  'week': async (p, a) => { await H.setView(p, a, 'Week'); },
  'day': async (p, a) => { await H.setView(p, a, 'Day'); },
  '3months': async (p, a) => { await H.setView(p, a, '3 Months'); },
  'year': async (p, a) => { await H.setView(p, a, 'Year'); },
  'agenda': async (p, a) => { await H.setView(p, a, 'Agenda'); },
  'agenda-empty': async (p, a) => {
    await H.setView(p, a, 'Agenda');
    const next = a === 'sf' ? p.locator('.e-toolbar-item.e-next') : p.locator('[data-testid="nav-next"]');
    for (let i = 0; i < 6; i++) await next.click();
    await wait(p);
  },
  'date-picker': async (p, a) => {
    await (a === 'sf' ? p.locator('.e-toolbar-item.e-date-range') : p.locator('[data-testid="current-date-range"]')).click(); await wait(p);
  },
  'quick-create': async (p, a) => { await tap(p, await H.monthCell(p, a, 23)); await wait(p, 800); },
  'quick-create-week': async (p, a) => { await H.setView(p, a, 'Week'); await H.hitSlot(p, a, 15, 9); await wait(p, 800); },
  'quick-info': async (p, a) => { await H.setView(p, a, 'Week'); await H.event(p, a, 'Dentist').click(); await wait(p, 800); },
  'quick-info-month': async (p, a) => { await tap(p, H.event(p, a, 'Lunch with Sam')); await wait(p, 800); },
  'quick-info-recurring': async (p, a) => { await tap(p, H.event(p, a, 'Team standup')); await wait(p, 800); },
  'editor-new': async (p, a) => {
    if (phone(p)) { await tap(p, await H.monthCell(p, a, 23)); await wait(p); await H.quickCreate(p, a).getByRole('button', { name: /more details/i }).tap(); }
    else await (await H.monthCell(p, a, 23)).dblclick();
    await wait(p, 900);
  },
  'editor-edit': async (p, a) => { await H.setView(p, a, 'Week'); await H.openEditorFor(p, a, 'Dentist'); await wait(p, 600); },
  'editor-allday': async (p, a) => { await H.openEditorFor(p, a, 'Conference'); await wait(p, 600); },
  'edit-recurring-prompt': async (p, a) => { await H.openEditorFor(p, a, 'Team standup'); await wait(p, 600); },
  'editor-recurring-series': async (p, a) => {
    await H.openEditorFor(p, a, 'Team standup'); await wait(p, 600);
    await H.confirmButton(p, a, a === 'sf' ? 'Edit Following Events|Edit Series|Entire Series' : 'ENTIRE SERIES'); await wait(p, 800);
  },
  'delete-confirm': async (p, a) => { await H.pressDeleteFor(p, a, 'Lunch with Sam'); await wait(p, 600); },
  'delete-undo-toast': async (p, a) => {
    await H.pressDeleteFor(p, a, 'Lunch with Sam'); await H.confirmButton(p, a, 'DELETE'); await wait(p, 800);
  },
  'delete-recurring-prompt': async (p, a) => { await H.pressDeleteFor(p, a, 'Team standup'); await wait(p, 600); },
  'more-popup': async (p, a) => {
    const next = a === 'sf' ? p.locator('.e-month-view .e-more-indicator').first() : p.locator('[data-testid="more-events"]').first();
    await tap(p, next); await wait(p, 800);
  },
  'help': async (p) => { await tap(p, p.locator('[aria-label="Show help"]:visible, button:has-text("Help"):visible').first()); await wait(p); },
  'search': async (p) => {
    if (phone(p)) { await p.locator('button[aria-label*="menu" i]:visible, button[aria-label*="more" i]:visible').first().tap(); await wait(p, 300); await p.getByText('Search', { exact: false }).locator('visible=true').first().tap(); }
    else await p.locator('[aria-label="Search events"]').click();
    await wait(p, 400);
    await p.locator('input[placeholder*="earch" i]:visible').first().fill('a'); await wait(p, 600);
  },
  'settings': async (p) => {
    if (phone(p)) { await p.locator('button[aria-label*="menu" i]:visible, button[aria-label*="more" i]:visible').first().tap(); await wait(p, 300); await p.getByText('Settings').locator('visible=true').first().tap(); }
    else await p.locator('[data-testid="settings-button-desktop"]').click();
    await wait(p, 700);
  },
  'notes': async (p) => {
    if (phone(p)) return;
    await p.getByText('Notes', { exact: true }).locator('visible=true').first().click(); await wait(p, 600);
  },
  'quick-add-dialog': async (p) => {
    if (phone(p)) { await p.locator('button[aria-label*="menu" i]:visible, button[aria-label*="more" i]:visible').first().tap(); await wait(p, 300); await p.getByText('Add Event', { exact: false }).locator('visible=true').first().tap(); }
    else await p.locator('button:has-text("+Event"), [aria-label="Quick add event"]').locator('visible=true').first().click();
    await wait(p, 700);
  },
  'mobile-menu': async (p) => {
    if (!phone(p)) return;
    await p.locator('button[aria-label*="menu" i]:visible, button[aria-label*="more" i]:visible').first().tap(); await wait(p, 500);
  },
  'claim-dialog': async (p) => {
    await p.locator('button:has-text("Claim")').locator('visible=true').first().click(); await wait(p, 700);
  },
  'recents': async (p) => {
    if (phone(p)) return;
    await p.locator('[aria-label*="ecent" i]:visible, button:has(svg.chevron):visible').first().hover().catch(() => {}); await wait(p, 600);
  },
};

const DEFAULT_SCREENS = {
  'desktop-en': Object.keys(SCREENS),
  'desktop-en-dark': ['month', 'week', 'quick-info', 'editor-edit', 'settings', 'year', 'agenda'],
  'desktop-fr': ['month', 'week', 'editor-edit', 'agenda', 'quick-info'],
  'phone-en': ['month', 'week', 'day', 'agenda', 'year', 'quick-create', 'quick-info-month', 'editor-new', 'editor-edit', 'mobile-menu', 'settings', 'search', 'quick-add-dialog', 'delete-confirm', 'edit-recurring-prompt'],
  'phone-en-dark': ['month', 'week', 'editor-new'],
};

(async () => {
  const [profile = 'desktop-en', ...only] = process.argv.slice(2);
  const prof = PROFILES[profile];
  const screens = only.length ? only : DEFAULT_SCREENS[profile];
  const browser = await chromium.launch();
  const dir = `${OUT}/${profile}`;
  fs.mkdirSync(dir, { recursive: true });
  for (const name of screens) {
    for (const app of ['sf', 'nc']) {
      const ctx = await browser.newContext({
        viewport: prof.viewport, locale: prof.locale, timezoneId: prof.timezoneId, colorScheme: prof.colorScheme,
        isMobile: !!prof.mobile, hasTouch: !!prof.mobile, deviceScaleFactor: prof.mobile ? 2 : 1, baseURL: BASE,
      });
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      try {
        await H.openApp(p, app, { settings: prof.settings });
        await SCREENS[name](p, app);
        await p.screenshot({ path: `${dir}/${name}-${H.APPS[app].label}.png` });
        console.log('ok  ', profile, name, app, errs.length ? 'pageerrors: ' + errs.join('|').slice(0, 120) : '');
      } catch (e) {
        await p.screenshot({ path: `${dir}/${name}-${H.APPS[app].label}.png` }).catch(() => {});
        console.log('FAIL', profile, name, app, String(e.message).split('\n')[0].slice(0, 160));
      }
      await ctx.close();
    }
  }
  await browser.close();
})();
