// @ts-check
/**
 * A fake, in-memory Firebase for journeys that must go through CalendarDataService (sync,
 * subscribe, the merge transaction, the write journal) WITHOUT touching the shared database.
 *
 * It replaces CalendarDataService.db (the '/calendars' ref) the moment that script has loaded,
 * stubs the lookup Cloud Function, and silences AuthorSignal (it writes to the real database).
 * Nothing else is faked: sync() runs its real transaction body against this store.
 *
 *   const fake = await installFakeStore(page, { id: 'fakecal', title: 'Fake', events: [...], options: {} });
 *   await page.goto('/nativecal/fakecal');
 *   await fake.node(page)  // what the "server" holds
 */

async function installFakeStore(page, calendar) {
  await page.addInitScript((cal) => {
    const nodes = { [cal.id]: JSON.parse(JSON.stringify(cal)) };
    const listeners = {};
    const clone = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
    const snap = (v) => ({ val: () => clone(v), exists: () => v != null });
    const notify = (id) => (listeners[id] || []).slice().forEach((cb) => cb(snap(nodes[id])));
    const child = (id) => ({
      on(ev, cb) { (listeners[id] = listeners[id] || []).push(cb); setTimeout(() => cb(snap(nodes[id])), 0); return cb; },
      off() {},
      once(ev, cb) { const s = snap(nodes[id]); if (cb) cb(s); return Promise.resolve(s); },
      set(v, cb) { nodes[id] = clone(v); notify(id); if (cb) cb(null); return Promise.resolve(); },
      update(v) { nodes[id] = { ...(nodes[id] || {}), ...clone(v) }; notify(id); return Promise.resolve(); },
      transaction(fn, done) {
        const cur = nodes[id] === undefined ? null : clone(nodes[id]);
        const next = fn(cur);
        if (next === undefined) { if (done) done(null, false, snap(nodes[id])); return; }
        nodes[id] = clone(next); notify(id);
        if (done) done(null, true, snap(nodes[id]));
      },
    });
    window.__fake = { nodes, writes: 0, root: { child } };
  }, calendar);

  await page.route(/\/services\/CalendarDataService\.js/, async (route) => {
    const res = await route.fetch();
    const body = await res.text();
    await route.fulfill({
      response: res,
      body: body + `
;(function () {
  CalendarDataService.db = window.__fake.root;
  CalendarDataService.lookupCalendar = async (slug) => ({ data: { found: true, isReadOnly: false, actualSlug: slug } });
})();`,
    });
  });
  await page.route(/\/services\/AuthorSignal\.js/, async (route) => {
    const res = await route.fetch();
    const body = await res.text();
    await route.fulfill({ response: res, body: body + '\n;AuthorSignal.touch = function () {};' });
  });

  return {
    /** The calendar node the fake server holds. */
    node: (p) => p.evaluate((id) => window.__fake.nodes[id], calendar.id),
    /** The events on that node (array form). */
    events: async (p) => {
      const n = await p.evaluate((id) => window.__fake.nodes[id], calendar.id);
      const ev = n && n.events;
      return Array.isArray(ev) ? ev : Object.values(ev || {});
    },
  };
}

module.exports = { installFakeStore };
