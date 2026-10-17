// @ts-check
/**
 * Shared helpers for the Syncfusion <-> NativeCal parity work: the screenshot script
 * (scripts/nativecal-parity-shots.js) and the parity journeys (nativecal-parity.spec.js).
 *
 * Both apps run on the HOMEPAGE calendar ("/" and "/nativecal/"), which keeps its events
 * in localStorage under "calendar". That makes the saved data readable without touching
 * the shared Firebase database, and both apps write it through the same Calendar model.
 *
 * `app` is 'sf' (Syncfusion, the production app) or 'nc' (NativeCal).
 */

const APPS = {
  sf: { label: 'syncfusion', path: '/' },
  nc: { label: 'native', path: '/nativecal/' },
};

/** The clock every parity run uses: Wednesday Oct 14 2026, 10:30 local. */
const NOW = '2026-10-14T10:30:00';

const day = (page, d, h = 0, m = 0) => page.evaluate(([dd, hh, mm]) => new Date(2026, 9, dd, hh, mm).getTime(), [d, h, m]);

/**
 * Runs in the browser before any page script: seeds the homepage calendar and settings.
 * `opts.settings` (object) is saved as the global settings; leave it out to let the app
 * detect them from the browser locale (what a first-time visitor gets).
 * `opts.welcome` leaves the first-run welcome unseen (a brand-new visitor).
 * `opts.events` replaces the seeded events with [{ title, start, end, isAllDay?, type?, ... }].
 */
function seedInBrowser(opts) {
  const L = (d, h = 0, m = 0) => new Date(2026, 9, d, h, m).toISOString();
  const ev = (id, title, start, end, extra = {}) => ({
    id, title, description: '', repeat: '', recurrencerule: '', start, end, type: 1,
    recurrenceID: null, recurrenceException: null, isAllDay: false, ...extra,
  });
  const events = opts.events ? opts.events.map((e, i) => ev('x' + i, e.title, e.start, e.end, e)) : opts.empty ? [ev('s0', 'Sample event', L(14, 12), L(14, 13))] : [
    ev('e1', 'Team standup', L(5, 9), L(5, 9, 30), { type: 1, recurrencerule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR;INTERVAL=1;' }),
    ev('e2', 'Lunch with Sam', L(14, 12), L(14, 13), { type: 4 }),
    ev('e3', 'Dentist', L(14, 14), L(14, 15), { type: 2, description: 'Bring insurance card. https://example.com/dentist' }),
    ev('e4', 'Design review', L(14, 14, 30), L(14, 15, 30), { type: 5 }),
    ev('e5', 'Conference', L(20), L(23), { type: 3, isAllDay: true }),
    ev('e6', 'Maya birthday', L(15), L(16), { type: 6, isAllDay: true }),
    ev('e7', 'Red-eye flight', L(17, 22), L(18, 2), { type: 7 }),
    ev('e8', 'Soccer', L(21, 17), L(21, 18), { type: 2 }),
    ev('e9', 'Piano', L(21, 18, 30), L(21, 19, 30), { type: 4 }),
    ev('e10', 'Groceries', L(21, 19), L(21, 20), { type: 6 }),
    ev('e11', 'Call mom', L(21, 20), L(21, 21), { type: 8 }),
  ];
  try {
    if (!opts.welcome) localStorage.setItem('pastecal_welcome_seen', '1');   // opts.welcome: a first-time visitor
    if (!localStorage.getItem('calendar')) {
      localStorage.setItem('calendar', JSON.stringify({
        id: 'parity01', title: 'Family Calendar', events,
        options: { notes: 'Pickup is at 3pm.\nHouse rules: shoes off.', defaultView: 'month' },
      }));
    }
    if (opts.settings && !localStorage.getItem('pastecal_global_settings')) {
      localStorage.setItem('pastecal_global_settings', JSON.stringify(opts.settings));
    }
  } catch (e) { /* storage blocked */ }
}

const EN_SETTINGS = {
  firstDayOfWeek: '0', timeFormat: '12', defaultView: 'Month', customViewDuration: 3,
  customViewUnit: 'Months', startHour: '05:00', darkMode: 'light', dateFormat: 'auto',
};

/**
 * Open an app on the homepage calendar with the fixed clock and seeded data.
 * Resolves once the grid has drawn events.
 */
async function openApp(page, app, opts = {}) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(seedInBrowser, opts);
  await page.goto(APPS[app].path);
  await settled(page, app);
}

/**
 * Open a NAMED calendar served by the fake in-memory store (see fake-store.js), so the page
 * goes through CalendarDataService for real while the shared database is never touched.
 */
async function openFake(page, app, calendar, opts = {}) {
  const { installFakeStore } = require('./fake-store');
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript((welcome) => { try { if (!welcome) localStorage.setItem('pastecal_welcome_seen', '1'); } catch (e) { /* blocked */ } }, !!opts.welcome);
  const fake = await installFakeStore(page, calendar, opts);
  await page.goto(APPS[app].path + calendar.id);
  await settled(page, app);
  return fake;
}

/** The Vue root's public instance, for calling the app's own methods from a test. */
const vm = (page) => page.evaluateHandle(() => document.querySelector('#app')._vnode.component.proxy);

async function settled(page, app) {
  await page.waitForSelector(app === 'sf' ? '.e-schedule .e-appointment' : '.nc .nc-bar, .nc .nc-timed, .nc .nc-agenda-item, .nc .nc-mini', { timeout: 20000 });
  await page.waitForTimeout(700);
}

const VIEW_TEST_ID = { Day: 'Day', Week: 'Week', Month: 'Month', '3 Months': '3Months', Year: 'Year', Agenda: 'Agenda' };

/** Switch the calendar view by its toolbar label (Day, Week, Month, 3 Months, Year, Agenda). */
async function setView(page, app, name) {
  const phone = (page.viewportSize()?.width || 1280) < 768;
  if (app === 'sf') {
    // On a phone Syncfusion folds the view buttons into the toolbar's overflow menu.
    const item = page.locator('.e-toolbar-item.e-views', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') });
    if (phone && !(await item.first().isVisible().catch(() => false))) await page.locator('.e-schedule .e-hor-nav').tap();
    await item.locator('visible=true').first().click();
  } else {
    if (phone) await page.locator('[data-testid="view-menu"]').click();
    await page.locator(`[data-testid="view-${VIEW_TEST_ID[name]}"]`).locator('visible=true').first().click();
  }
  await page.waitForTimeout(600);
}

/** The month-grid cell for Oct `d` 2026. */
async function monthCell(page, app, d) {
  const ms = await day(page, d);
  return page.locator(app === 'sf' ? `.e-month-view .e-work-cells[data-date="${ms}"]` : `.nc-cell[data-day="${ms}"]`);
}

/** A timed slot (week/day view) on Oct `d` at `hour` (30-minute slot on the hour). */
async function timeSlot(page, app, d, hour) {
  if (app === 'sf') {
    const ms = await day(page, d, Math.floor(hour), (hour % 1) * 60);
    return page.locator(`.e-content-wrap .e-work-cells[data-date="${ms}"]`);
  }
  const ms = await day(page, d);
  const col = page.locator(`.nc-col[data-day="${ms}"]`);
  const box = await col.boundingBox();
  // The slot rows are 48px per hour from the first visible hour.
  const first = 5;
  return { box, y: (hour - first) * 48 + 6, col };
}

/** Click (or double-click, or tap) the slot found by timeSlot. */
async function hitSlot(page, app, d, hour, how = 'click') {
  const s = await timeSlot(page, app, d, hour);
  if (app === 'sf') { await s[how === 'dblclick' ? 'dblclick' : 'click'](); return; }
  await s.col.scrollIntoViewIfNeeded();
  const position = { x: 20, y: s.y };
  await s.col[how === 'dblclick' ? 'dblclick' : 'click']({ position });
}

const eventSel = (app) => (app === 'sf' ? '.e-appointment' : '.nc-bar, .nc-timed, .nc-agenda-item');
const event = (page, app, title) => page.locator(eventSel(app), { hasText: title }).first();

const quickPopup = (page, app) => page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open' : '[data-testid="event-popover"]');
const quickCreate = (page, app) => page.locator(app === 'sf' ? '.e-quick-popup-wrapper.e-popup-open .e-cell-popup' : '[data-testid="quick-create"]');
const editorDialog = (page, app) => page.locator(app === 'sf' ? '.e-schedule-dialog.e-popup-open' : '[data-testid="event-editor"]');

/** Open an event's quick-info popup and press Edit. */
async function openEditorFor(page, app, title) {
  await event(page, app, title).click();
  await page.waitForTimeout(400);
  const pop = quickPopup(page, app);
  await pop.locator(app === 'sf' ? '.e-edit' : '[data-testid="popover-edit"]').click();
  await page.waitForTimeout(500);
}

/** Open an event's quick-info popup and press Delete. */
async function pressDeleteFor(page, app, title) {
  await event(page, app, title).click();
  await page.waitForTimeout(400);
  await quickPopup(page, app).locator(app === 'sf' ? '.e-delete' : '[data-testid="popover-delete"]').click();
  await page.waitForTimeout(500);
}

/** The dialog Syncfusion/NativeCal show for recurring events and delete confirms. */
const confirmDialog = (page, app) => page.locator(app === 'sf' ? '.e-quick-dialog.e-popup-open' : '[data-testid="confirm-dialog"]');

/** Click a button in the confirm dialog by its (case-insensitive) label. */
async function confirmButton(page, app, label) {
  await confirmDialog(page, app).getByRole('button', { name: new RegExp(`^\\s*${label}\\s*$`, 'i') }).click();
  await page.waitForTimeout(500);
}

/** Type a title into whichever title box is open (quick create or editor), then save. */
async function saveEditor(page, app) {
  // On a phone Syncfusion's editor has no Save button: Save is a check icon in the header.
  const phone = (page.viewportSize()?.width || 1280) < 768;
  const sfSave = phone ? '.e-save-icon' : '.e-event-save';
  await editorDialog(page, app).locator(app === 'sf' ? sfSave : '[data-testid="editor-save"]').click();
  await page.waitForTimeout(600);
}

/** The events as saved (homepage localStorage), sample/seed rows included. */
const savedEvents = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('calendar') || '{}').events || []));
const savedByTitle = async (page, title) => (await savedEvents(page)).filter((e) => e.title === title);

module.exports = {
  APPS, NOW, EN_SETTINGS, day, openApp, openFake, vm, settled, setView, monthCell, timeSlot, hitSlot, event, eventSel,
  quickPopup, quickCreate, editorDialog, openEditorFor, pressDeleteFor, confirmDialog, confirmButton,
  saveEditor, savedEvents, savedByTitle,
};
