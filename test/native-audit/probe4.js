const { chromium } = require('@playwright/test');
const f = require('./fixtures');
(async () => {
  const ev = [...f.baseEvents(), { id: 'dst-10', title: 'Ten oclock', start: '2026-11-01T15:00:00.000Z', end: '2026-11-01T16:00:00.000Z', type: 1, isAllDay: false, description: '', repeat: '', recurrencerule: '', recurrenceID: null, recurrenceException: null }];
  console.log(String(await f.reset('aud-probe', ev)).slice(0, 80));
  console.log((await f.getCal('aud-probe')).calendar.events.filter(e => e.id.startsWith('dst')));
})();
