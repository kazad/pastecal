/**
 * EventTableModel (public/services/EventTableModel.js): the Table view's rows, cell edits,
 * bulk shifts and deletes, and CSV/TSV import and export -- the parts that decide what
 * gets saved. Times are checked in America/Los_Angeles.
 *
 * Run: node --test test/unit/event-table.test.js
 */
process.env.TZ = 'America/Los_Angeles';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.Event = new Function('Utils', `${fs.readFileSync(path.join(__dirname, '../../public/models/Event.js'), 'utf8')}\nreturn Event;`)({ uuidv4: () => 'u' });
const M = require('../../public/services/EventTableModel.js');
const EventStore = require('../../public/services/EventStore.js');

const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString();
const timed = (id, title, d, h, extra = {}) => ({ id, title, start: local(2026, 10, d, h), end: local(2026, 10, d, h + 1), type: 1, isAllDay: false, description: '', ...extra });
const allDay = (id, title, d1, d2) => ({ id, title, start: local(2026, 10, d1), end: local(2026, 10, d2 + 1), type: 5, isAllDay: true, description: '' });
const apply = (events, commands) => EventStore.apply(events, { type: 'batch', commands }).events;

test('a row shows local dates and times; an all-day end date is the last day, inclusive', () => {
  const r = M.toRow(allDay('v', 'Vacation', 20, 23));
  assert.deepEqual([r.startDate, r.endDate, r.startTime, r.isAllDay], ['2026-10-20', '2026-10-23', '', true]);
  const t = M.toRow(timed('a', 'Lunch', 8, 12));
  assert.deepEqual([t.startDate, t.startTime, t.endTime], ['2026-10-08', '12:00', '13:00']);
});

test('moving the start keeps the length; an end before the start is refused with a sentence', () => {
  const e = timed('a', 'Lunch', 8, 12);
  const c = M.cellChanges(e, 'startTime', '15:30');
  assert.equal(c.start, local(2026, 10, 8, 15, 30));
  assert.equal(c.end, local(2026, 10, 8, 16, 30));
  assert.throws(() => M.cellChanges(e, 'endTime', '09:00'), /before the start/);
  const v = M.cellChanges(allDay('v', 'Vacation', 20, 23), 'startDate', '2026-10-27');
  assert.deepEqual([M.toRow({ ...allDay('v', 'V', 1, 1), ...v }).startDate, M.toRow({ ...allDay('v', 'V', 1, 1), ...v }).endDate], ['2026-10-27', '2026-10-30']);
});

test('all-day on and off', () => {
  const on = M.cellChanges(timed('a', 'Lunch', 8, 12), 'isAllDay', true);
  assert.equal(on.isAllDay, true);
  assert.equal(M.toRow({ ...timed('a', 'L', 8, 12), ...on }).endDate, '2026-10-08');
  const off = M.cellChanges(allDay('v', 'Vacation', 20, 23), 'isAllDay', false);
  assert.equal(off.start, local(2026, 10, 20, 9));
});

test('a repeat preset is the rule Syncfusion writes, anchored on the start', () => {
  const c = M.cellChanges(timed('a', 'Gym', 14, 7), 'preset', 'WEEKLY');   // Oct 14 2026 is a Wednesday
  assert.equal(c.recurrencerule, 'FREQ=WEEKLY;BYDAY=WE;INTERVAL=1;');
  assert.equal(M.repeatSummary('FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=12'), 'Weekly on Mon, Wed, Fri, 12 times');
  assert.equal(M.repeatPreset('FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=12'), 'CUSTOM');
});

test('shifting a series moves its weekdays, UNTIL, skipped dates and edited occurrences with it', () => {
  const series = timed('s', 'Standup', 5, 9, { recurrencerule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261130T170000Z;', recurrenceException: '20261012T160000Z' });
  const moved = timed('m', 'Standup (late)', 14, 11, { recurrenceID: 's', recurrenceException: '20261014T160000Z' });
  const other = timed('o', 'Other', 6, 9);
  const cmds = M.shiftCommands([series, moved, other], [M.keyOf(series)], 1);
  assert.equal(cmds.length, 2, 'the series and its edited occurrence, not the unrelated event');
  const s = cmds[0].changes;
  assert.match(s.recurrencerule, /BYDAY=TU,TH/);
  assert.match(s.recurrencerule, /UNTIL=20261201T170000Z/);
  assert.equal(s.recurrenceException, '20261013T160000Z');
  assert.equal(cmds[1].changes.recurrenceException, '20261015T160000Z');
  // ...and the store accepts the batch as one change.
  const next = apply([series, moved, other], cmds);
  assert.equal(next.find((e) => e.id === 'm').start, local(2026, 10, 15, 11));
});

test('deleting a series row removes its edited occurrences too, so nothing is orphaned', () => {
  const series = timed('s', 'Standup', 5, 9, { recurrencerule: 'FREQ=DAILY;INTERVAL=1;' });
  const occ = timed('m', 'Standup', 7, 10, { recurrenceID: 's' });
  const cmds = M.removeCommands([series, occ, timed('x', 'Keep', 2, 9)], [M.keyOf(series)]);
  assert.deepEqual(cmds.map((c) => c.key), ['m|s', 's|']);
  assert.deepEqual(apply([series, occ, timed('x', 'Keep', 2, 9)], cmds).map((e) => e.id), ['x']);
});

test('export: header, spreadsheet-safe cells, ids; it parses back to the same cells', () => {
  const rows = [M.toRow(timed('a', '=HYPERLINK("x")', 8, 12, { description: 'line, with "quotes"' }))];
  const csv = M.toDelimited(rows, ',', ['Blue']);
  assert.match(csv, /^Title,Start date,Start time/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  const back = M.parseDelimited(csv).rows;
  assert.equal(back[1][0], "'=HYPERLINK(\"x\")");
  assert.equal(back[1][9], 'line, with "quotes"');
  assert.equal(back[1][10], 'a');
});

test('import: rows pasted from a sheet with their own headers, in any order', () => {
  const tsv = 'Date\tEvent\tTime\tCategory\n10/20/2026\tPractice\t5:30 PM\tGreen\nOct 22, 2026\tGame\t9am\t4\n\tNo date\t\t\n';
  const plan = M.planImport(tsv, [], { labels: ['Blue', 'Pink', 'Coral', 'Green'] });
  assert.deepEqual(plan.rows.map((r) => r.status), ['new', 'new', 'error']);
  const [a, b] = plan.rows.map((r) => r.command && r.command.event);
  assert.equal(a.start, local(2026, 10, 20, 17, 30));
  assert.equal(a.end, local(2026, 10, 20, 18, 30), 'no end: an hour');
  assert.equal(a.type, 4);
  assert.equal(b.start, local(2026, 10, 22, 9));
  assert.equal(plan.rows[2].message, 'No date');
});

test('import: no time means all-day; day-first dates when asked; European ; CSV', () => {
  const plan = M.planImport('Title;Date;End date\nTrip;7/1/2026;9/1/2026\n', [], { dayFirst: true });
  const e = plan.rows[0].command.event;
  assert.equal(e.isAllDay, true);
  assert.deepEqual([M.toRow(e).startDate, M.toRow(e).endDate], ['2026-01-07', '2026-01-09']);
});

test('round trip: export, edit in a spreadsheet, paste back -> updates by ID, adds the new row, never deletes', () => {
  const events = [timed('a', 'Lunch', 8, 12), allDay('v', 'Vacation', 20, 23), timed('s', 'Gym', 14, 7, { recurrencerule: 'FREQ=WEEKLY;BYDAY=WE;INTERVAL=1;' })];
  const labels = ['Blue', 'Pink', 'Coral', 'Green', 'Orange'];
  const csv = M.toDelimited(events.map((e) => M.toRow(e, events)), ',', labels);
  const lines = csv.trim().split('\r\n');
  lines[1] = lines[1].replace('Lunch', 'Lunch with Sam').replace('12:00', '12:30');
  lines.splice(2, 1);                                   // a row deleted in the sheet
  lines.push('Dinner,2026-10-30,19:00,2026-10-30,20:00,,,,Pink,,');
  const plan = M.planImport(lines.join('\n'), events, { labels });
  assert.deepEqual(plan.rows.map((r) => r.status), ['update', 'same', 'new']);
  const next = apply(events, plan.rows.filter((r) => r.command).map((r) => r.command));
  assert.equal(next.length, 4, 'the row removed in the sheet is still in the calendar');
  const lunch = next.find((e) => e.id === 'a');
  assert.equal(lunch.title, 'Lunch with Sam');
  assert.equal(lunch.start, local(2026, 10, 8, 12, 30));
  assert.equal(next.find((e) => e.id === 's').recurrencerule, 'FREQ=WEEKLY;BYDAY=WE;INTERVAL=1;', 'the rule is untouched');
  assert.equal(next.find((e) => e.title === 'Dinner').type, 2);
});

// A weekly series with a skipped date and an edited occurrence, as the calendar stores them.
const seriesSeed = () => [
  timed('s1', 'Standup', 5, 9, { recurrencerule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=6;', recurrenceException: '20261012T160000Z' }),
  timed('s1x', 'Standup (moved)', 12, 11, { recurrenceID: 's1', recurrenceException: '20261012T160000Z' }),
  timed('a', 'Lunch', 8, 12),
];

test('a new date for a series moves it whole: weekday, skipped dates and its edited occurrence', () => {
  const events = seriesSeed();
  const cmds = M.editCommands(events, 's1|', 'startDate', '2026-10-06');
  const next = apply(events, cmds);
  const s = next.find((e) => e.id === 's1');
  assert.match(s.recurrencerule, /BYDAY=TU/);
  assert.equal(s.recurrenceException, '20261013T160000Z');
  assert.equal(next.find((e) => e.id === 's1x').recurrenceException, '20261013T160000Z');
});

test('a new start time for a series with changed dates is refused with a sentence, not half-saved', () => {
  assert.throws(() => M.editCommands(seriesSeed(), 's1|', 'startTime', '10:00'), /Edit, in the calendar/);
  assert.throws(() => M.editCommands(seriesSeed(), 's1|', 'isAllDay', true), /Edit, in the calendar/);
  // ...and is fine for a plain series, or a plain event.
  const plain = [timed('p', 'Gym', 5, 7, { recurrencerule: 'FREQ=DAILY;INTERVAL=1;' })];
  assert.equal(M.editCommands(plain, 'p|', 'startTime', '08:00')[0].changes.start, local(2026, 10, 5, 8));
});

test('a new repeat pattern starts clean: skipped dates and edited occurrences go', () => {
  const next = apply(seriesSeed(), M.editCommands(seriesSeed(), 's1|', 'preset', 'DAILY'));
  assert.deepEqual(next.map((e) => e.id).sort(), ['a', 's1']);
  assert.equal(next.find((e) => e.id === 's1').recurrenceException, null);
});

test('import: a series with changed dates is not re-timed by a pasted row; a new pattern drops its occurrences', () => {
  const events = seriesSeed();
  const csv = M.toDelimited(events.map((e) => M.toRow(e, events)), ',', ['Blue']);
  const retimed = csv.replace(/^Standup,2026-10-05,09:00,2026-10-05,10:00/m, 'Standup,2026-10-05,10:00,2026-10-05,11:00');
  assert.notEqual(retimed, csv);
  const plan = M.planImport(retimed, events, { labels: ['Blue'] });
  assert.equal(plan.rows[0].status, 'error');
  const daily = M.planImport('ID,Repeat\ns1,Daily\n', events, { labels: ['Blue'] });
  assert.equal(daily.rows[0].status, 'update');
  assert.deepEqual(apply(events, [daily.rows[0].command]).map((e) => e.id).sort(), ['a', 's1']);
});
