/**
 * EventTableModel -- the pure half of the Table view (components/EventTable.js).
 *
 * The Table shows one row per STORED event (a repeating series is one row, not one per
 * occurrence; an occurrence someone edited on its own is its own row, as it is stored).
 * Everything here turns rows into EventStore commands and text into rows, without
 * touching the page, so the rules are unit-tested in node (test/unit/event-table.test.js):
 *
 *   toRow(event, all)              a stored event -> what the table shows (local dates/times)
 *   cellChanges(event, field, v)   one edited cell -> the `changes` of an update command
 *   shiftChanges(event, days)      move an event N days, its repeat rule and skipped dates too
 *   removeCommands(events, keys)   delete rows; a series takes its edited occurrences with it
 *   toDelimited(rows, sep)         rows -> CSV / TSV (with a header, spreadsheet-safe)
 *   parseDelimited(text)           CSV / TSV text -> cells (quotes, ; for European Excel)
 *   planImport(text, events, opt)  pasted text -> the adds and updates it means, row by row
 *
 * Dates: all-day events are stored as the writer's local midnight, end exclusive (see
 * Event.allDayDateUTC); the table shows the viewer's local dates with an INCLUSIVE end
 * date, like every calendar app does, and writes the legacy form back. Timed events are
 * shown and edited in the viewer's local time.
 */
(function (root) {
    'use strict';

    const DAY = 86400000;
    const blank = (v) => v === undefined || v === null || v === '';
    const pad = (n) => String(n).padStart(2, '0');
    const keyOf = (e) => `${blank(e.id) ? '' : String(e.id)}|${blank(e.recurrenceID) ? '' : String(e.recurrenceID)}`;

    /** Local Date -> "YYYY-MM-DD" / "HH:MM". */
    const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    /** "YYYY-MM-DD" (+ "HH:MM") -> local Date, or null. */
    function localDate(dateStr, timeStr) {
        const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(dateStr || '').trim());
        if (!m) return null;
        const t = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || '').trim());
        const d = new Date(+m[1], +m[2] - 1, +m[3], t ? +t[1] : 0, t ? +t[2] : 0);
        return isNaN(d.getTime()) ? null : d;
    }
    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds());

    /** A stored all-day instant -> the viewer's local midnight of its date (Event.allDayToLocal). */
    function allDayLocal(v) {
        if (root.Event && root.Event.allDayToLocal) return root.Event.allDayToLocal(v);
        const d = new Date(v);
        if (isNaN(d.getTime())) return null;
        const utc = new Date(Math.floor((d.getTime() + 13 * 3600000 + 1000) / DAY) * DAY);
        return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    }

    /** Shown range of an event: local start, and local end (all-day: the LAST day, inclusive). */
    function range(e) {
        if (e.isAllDay) {
            const s = allDayLocal(e.start);
            let end = allDayLocal(e.end);
            if (!s) return { start: null, end: null };
            end = end && end > s ? addDays(end, -1) : s;
            return { start: s, end };
        }
        const s = new Date(e.start), end = new Date(e.end);
        return { start: isNaN(s) ? null : s, end: isNaN(end) ? null : end };
    }

    // ---- repeat rules -------------------------------------------------------------------
    const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const DAY_NAMES = { SU: 'Sun', MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat' };
    function parseRule(rule) {
        const out = {};
        for (const part of String(rule || '').split(';')) {
            const [k, v] = part.split('=');
            if (k && v !== undefined) out[k.trim().toUpperCase()] = v.trim();
        }
        return out;
    }
    const buildRule = (p) => Object.entries(p).map(([k, v]) => `${k}=${v}`).join(';') + ';';

    /** "Weekly on Mon, Wed, Fri, 12 times" -- the Repeat column, for people. */
    function repeatSummary(rule) {
        const p = parseRule(rule);
        if (!p.FREQ) return '';
        const n = parseInt(p.INTERVAL, 10) || 1;
        const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[p.FREQ] || p.FREQ.toLowerCase();
        let s = n === 1 ? ({ DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly' }[p.FREQ] || p.FREQ) : `Every ${n} ${unit}s`;
        if (p.BYDAY && p.FREQ === 'WEEKLY') s += ' on ' + p.BYDAY.split(',').map((d) => DAY_NAMES[d.slice(-2)] || d).join(', ');
        if (p.COUNT) s += `, ${p.COUNT} times`;
        else if (p.UNTIL) {
            const m = /^(\d{4})(\d{2})(\d{2})/.exec(p.UNTIL);
            if (m) s += `, until ${m[1]}-${m[2]}-${m[3]}`;
        }
        return s;
    }

    /** The preset a rule is ('', DAILY, WEEKLY, MONTHLY, YEARLY), or 'CUSTOM'. */
    function repeatPreset(rule) {
        const p = parseRule(rule);
        if (!p.FREQ) return '';
        const extra = Object.keys(p).filter((k) => !['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH'].includes(k));
        if (extra.length || (parseInt(p.INTERVAL, 10) || 1) !== 1) return 'CUSTOM';
        if (p.FREQ === 'WEEKLY' && p.BYDAY && p.BYDAY.includes(',')) return 'CUSTOM';
        return p.FREQ;
    }

    /** A preset as the rule Syncfusion writes for it, anchored on the event's start date. */
    function presetRule(preset, start) {
        const d = start instanceof Date ? start : new Date(start);
        switch (preset) {
            case 'DAILY': return 'FREQ=DAILY;INTERVAL=1;';
            case 'WEEKLY': return `FREQ=WEEKLY;BYDAY=${WEEKDAYS[d.getDay()]};INTERVAL=1;`;
            case 'MONTHLY': return `FREQ=MONTHLY;BYMONTHDAY=${d.getDate()};INTERVAL=1;`;
            case 'YEARLY': return `FREQ=YEARLY;BYMONTHDAY=${d.getDate()};BYMONTH=${d.getMonth() + 1};INTERVAL=1;`;
            default: return '';
        }
    }

    // Recurrence stamps ("20261015T160000Z", UNTIL and skipped dates) moved N days in LOCAL
    // time, so a 9am occurrence stays 9am across a DST change.
    function shiftStamp(stamp, days) {
        const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(String(stamp).trim());
        if (!m) return stamp;
        const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
        const moved = addDays(d, days);
        return moved.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    }

    // ---- rows ---------------------------------------------------------------------------

    /**
     * One stored event as the table shows it. `all` is the whole list, to name the series an
     * edited occurrence belongs to and to count a series' own occurrences.
     */
    function toRow(e, all) {
        const r = range(e);
        const series = !blank(e.recurrenceID) ? (all || []).find((x) => blank(x.recurrenceID) && String(x.id) === String(e.recurrenceID)) : null;
        return {
            key: keyOf(e),
            id: e.id,
            title: e.title || '',
            description: e.description || '',
            type: parseInt(e.type, 10) || 1,
            isAllDay: !!e.isAllDay,
            startDate: r.start ? ymd(r.start) : '',
            startTime: r.start && !e.isAllDay ? hm(r.start) : '',
            endDate: r.end ? ymd(r.end) : '',
            endTime: r.end && !e.isAllDay ? hm(r.end) : '',
            startMs: r.start ? r.start.getTime() : NaN,
            endMs: r.end ? r.end.getTime() : NaN,
            rule: e.recurrencerule || '',
            repeat: !blank(e.recurrenceID) ? `Changed occurrence of "${series ? series.title : 'a series'}"` : repeatSummary(e.recurrencerule),
            preset: repeatPreset(e.recurrencerule),
            occurrence: !blank(e.recurrenceID),
            recurring: !blank(e.recurrencerule) && blank(e.recurrenceID),
        };
    }

    /** All-day local dates -> the stored legacy form (writer's local midnight, end exclusive). */
    const allDayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
    const allDayEnd = (lastDay) => new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate() + 1).toISOString();

    class CellError extends Error {}

    /**
     * One edited cell -> the changes of an update command (EventStore diffs them again, so
     * an unchanged value is a no-op). Moving the start keeps the length, as calendars do;
     * an end before the start is refused here with a sentence, not saved.
     */
    function cellChanges(e, field, value) {
        const r = range(e);
        switch (field) {
            case 'title': return { title: String(value || '').trim() };
            case 'description': return { description: String(value || '') };
            case 'type': return { type: parseInt(value, 10) || 1 };
            case 'startDate':
            case 'startTime': {
                const date = field === 'startDate' ? value : ymd(r.start);
                const time = e.isAllDay ? '' : (field === 'startTime' ? value : hm(r.start));
                const next = localDate(date, time);
                if (!next) throw new CellError('That is not a date');
                if (e.isAllDay) {
                    const lenDays = Math.round((r.end - r.start) / DAY);
                    return { start: allDayStart(next), end: allDayEnd(addDays(next, lenDays)) };
                }
                const len = new Date(e.end) - new Date(e.start);
                return { start: next.toISOString(), end: new Date(next.getTime() + (isNaN(len) ? 3600000 : len)).toISOString() };
            }
            case 'endDate':
            case 'endTime': {
                const date = field === 'endDate' ? value : ymd(r.end);
                const time = e.isAllDay ? '' : (field === 'endTime' ? value : hm(r.end));
                const next = localDate(date, time);
                if (!next) throw new CellError('That is not a date');
                if (next < (e.isAllDay ? r.start : new Date(e.start))) throw new CellError('The end is before the start');
                return { end: e.isAllDay ? allDayEnd(next) : next.toISOString() };
            }
            case 'isAllDay': {
                const on = !!value;
                if (on === !!e.isAllDay) return {};
                if (on) return { isAllDay: true, start: allDayStart(r.start), end: allDayEnd(r.end && r.end >= r.start ? r.end : r.start) };
                // All-day -> timed: 9 to 10 on the first day, as the editor does.
                const s = new Date(r.start.getFullYear(), r.start.getMonth(), r.start.getDate(), 9);
                return { isAllDay: false, start: s.toISOString(), end: new Date(s.getTime() + 3600000).toISOString() };
            }
            case 'preset': {
                if (value === 'CUSTOM') return {};
                return { recurrencerule: presetRule(value, r.start), recurrenceException: null };
            }
            default: throw new CellError(`Unknown column ${field}`);
        }
    }

    /**
     * Move an event N days. A series moves whole: its rule's weekdays and day-of-month, its
     * end date (UNTIL) and its skipped dates move with it, or the skipped dates would land
     * on the wrong occurrences. (Its edited occurrences are separate rows; shiftCommands
     * moves them along.)
     */
    function shiftChanges(e, days) {
        const out = {};
        if (e.isAllDay) {
            const r = range(e);
            out.start = allDayStart(addDays(r.start, days));
            out.end = allDayEnd(addDays(r.end, days));
        } else {
            out.start = addDays(new Date(e.start), days).toISOString();
            out.end = addDays(new Date(e.end), days).toISOString();
        }
        if (!blank(e.recurrencerule)) {
            const p = parseRule(e.recurrencerule);
            const newStart = e.isAllDay ? allDayLocal(out.start) : new Date(out.start);
            if (p.BYDAY) {
                p.BYDAY = p.BYDAY.split(',').map((tok) => {
                    const m = /^([+-]?\d*)([A-Z]{2})$/.exec(tok.trim());
                    if (!m) return tok;
                    const i = WEEKDAYS.indexOf(m[2]);
                    return m[1] + WEEKDAYS[(((i + days) % 7) + 7) % 7];
                }).join(',');
            }
            if (p.BYMONTHDAY && !p.BYMONTHDAY.includes(',')) p.BYMONTHDAY = String(newStart.getDate());
            if (p.BYMONTH && !p.BYMONTH.includes(',')) p.BYMONTH = String(newStart.getMonth() + 1);
            if (p.UNTIL) p.UNTIL = shiftStamp(p.UNTIL, days);
            out.recurrencerule = buildRule(p);
        }
        if (!blank(e.recurrenceException)) {
            out.recurrenceException = String(e.recurrenceException).split(',').map((s) => s.trim()).filter(Boolean)
                .map((s) => shiftStamp(s, days)).join(',');
        }
        return out;
    }

    const SERIES_TIME = 'This event repeats and some of its dates were changed or skipped. Change its time with Edit, in the calendar\'s editor, so those dates move with it.';
    /** A series whose skipped dates or edited occurrences name its current start time. */
    const hasExceptions = (events, e) => !blank(e.recurrenceException) || occurrencesOf(events, e).length > 0;

    /**
     * One edited cell -> the commands it means, for any row. A repeating series is more than
     * its own fields: its skipped dates and edited occurrences are stamped with its start, so
     *   - a new date moves the whole series (shiftCommands: weekdays, UNTIL, stamps, occurrences);
     *   - a new start time or all-day switch on a series with such dates is refused with a
     *     sentence (the editor's "Entire series" handles it), rather than leaving them behind;
     *   - a new repeat pattern starts clean: skipped dates and edited occurrences go, as the
     *     calendar's own "Entire series" edit does.
     */
    function editCommands(events, key, field, value) {
        const e = (events || []).find((x) => keyOf(x) === key);
        if (!e) throw new CellError('That event is no longer in the calendar');
        const series = blank(e.recurrenceID) && !blank(e.recurrencerule);
        if (series && field === 'startDate') {
            const next = localDate(value);
            if (!next) throw new CellError('That is not a date');
            const days = Math.round((next - localDate(toRow(e).startDate)) / DAY);
            return days ? shiftCommands(events, [key], days) : [];
        }
        if (series && (field === 'startTime' || field === 'isAllDay') && hasExceptions(events, e)) {
            if (field === 'startTime' ? value === toRow(e).startTime : !!value === !!e.isAllDay) return [];
            throw new CellError(SERIES_TIME);
        }
        const changes = cellChanges(e, field, value);
        if (!Object.keys(changes).length) return [];
        const commands = [{ type: 'update', key, changes }];
        if (field === 'preset' && series) commands.unshift(...occurrencesOf(events, e).map((x) => ({ type: 'remove', key: keyOf(x) })));
        return commands;
    }

    /** The edited occurrences stored for a series row. */
    const occurrencesOf = (events, series) => (events || []).filter((x) => !blank(x.recurrenceID) && String(x.recurrenceID) === String(series.id));

    /** Shift rows; a series brings its edited occurrences (once, even if they are selected too). */
    function shiftCommands(events, keys, days) {
        const want = new Set(keys);
        const rows = (events || []).filter((e) => want.has(keyOf(e)));
        const seen = new Set(), commands = [];
        for (const e of rows) {
            for (const x of [e, ...(blank(e.recurrenceID) && !blank(e.recurrencerule) ? occurrencesOf(events, e) : [])]) {
                if (seen.has(keyOf(x))) continue;
                seen.add(keyOf(x));
                commands.push({ type: 'update', key: keyOf(x), changes: shiftChanges(x, days) });
            }
        }
        return commands;
    }

    /** Remove rows; a series takes its edited occurrences with it (as "Delete series" does). */
    function removeCommands(events, keys) {
        const want = new Set(keys);
        const seen = new Set(), commands = [];
        for (const e of (events || []).filter((x) => want.has(keyOf(x)))) {
            const group = blank(e.recurrenceID) ? [...occurrencesOf(events, e), e] : [e];
            for (const x of group) {
                if (seen.has(keyOf(x))) continue;
                seen.add(keyOf(x));
                commands.push({ type: 'remove', key: keyOf(x) });
            }
        }
        return commands;
    }

    // ---- CSV / TSV ----------------------------------------------------------------------

    const COLUMNS = ['Title', 'Start date', 'Start time', 'End date', 'End time', 'All day', 'Repeat', 'Repeat rule', 'Color', 'Notes', 'ID'];

    /**
     * A cell as a spreadsheet will read it. A value starting with = + - @ is a formula to
     * Sheets and Excel; titles on a shared calendar are written by other people, so those
     * get a leading ' (shown as text, stripped again by planImport).
     */
    function safeCell(v, sep) {
        let s = v === undefined || v === null ? '' : String(v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        if (sep === '\t') return s.replace(/[\t\r\n]+/g, ' ');
        return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    /** Rows -> delimited text with a header. `labels` names the colors (index 0 = color 1). */
    function toDelimited(rows, sep = ',', labels = []) {
        const lines = [COLUMNS.map((c) => safeCell(c, sep)).join(sep)];
        for (const r of rows) {
            lines.push([r.title, r.startDate, r.startTime, r.endDate, r.endTime, r.isAllDay ? 'Yes' : '', r.repeat,
                r.occurrence ? '' : r.rule, labels[r.type - 1] || String(r.type), r.description, r.key.endsWith('|') ? String(r.id) : r.key]
                .map((c) => safeCell(c, sep)).join(sep));
        }
        return lines.join('\r\n') + '\r\n';
    }

    /** CSV/TSV text -> rows of cells. Tab if the first line has one, else ; or , (whichever is more common). */
    function parseDelimited(text) {
        const src = String(text || '').replace(/^﻿/, '');
        const first = src.split(/\r?\n/)[0] || '';
        const sep = first.includes('\t') ? '\t' : ((first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',');
        const rows = [];
        let row = [], cell = '', quoted = false;
        for (let i = 0; i < src.length; i++) {
            const c = src[i];
            if (quoted) {
                if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
                else if (c === '"') quoted = false;
                else cell += c;
            } else if (c === '"' && cell === '') quoted = true;
            else if (c === sep) { row.push(cell); cell = ''; }
            else if (c === '\n' || c === '\r') {
                if (c === '\r' && src[i + 1] === '\n') i++;
                row.push(cell); rows.push(row); row = []; cell = '';
            } else cell += c;
        }
        if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
        return { sep, rows: rows.filter((r) => r.some((c) => c.trim() !== '')) };
    }

    // Header names people actually use, mapped to our fields.
    const ALIASES = {
        title: ['title', 'subject', 'name', 'event', 'summary', 'what'],
        startDate: ['start date', 'date', 'day', 'starts', 'start day', 'when'],
        startTime: ['start time', 'start', 'time', 'from', 'begins'],
        endDate: ['end date', 'ends', 'end day', 'until date'],
        endTime: ['end time', 'end', 'to', 'until', 'finish'],
        isAllDay: ['all day', 'all-day', 'allday', 'all day event'],
        repeat: ['repeat', 'repeats', 'recurrence', 'frequency'],
        rule: ['repeat rule', 'rrule', 'recurrence rule'],
        type: ['color', 'colour', 'type', 'category', 'label', 'kind'],
        description: ['notes', 'note', 'description', 'details', 'comments'],
        id: ['id', 'event id', 'key'],
    };
    const DEFAULT_ORDER = ['title', 'startDate', 'startTime', 'endDate', 'endTime', 'isAllDay', 'repeat', 'rule', 'type', 'description', 'id'];
    const norm = (s) => String(s || '').trim().toLowerCase().replace(/[_:]+/g, ' ').replace(/\s+/g, ' ');

    function headerMap(cells) {
        const map = [];
        let hits = 0;
        cells.forEach((c, i) => {
            const n = norm(c);
            const field = Object.keys(ALIASES).find((f) => ALIASES[f].includes(n));
            if (field && !map.includes(field)) { map[i] = field; hits++; }
        });
        return hits >= 2 || map.includes('title') ? map : null;
    }

    const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    /** A date as people type it -> "YYYY-MM-DD", or ''. dayFirst reads 7/1 as 7 January. */
    function parseDateText(s, dayFirst) {
        const t = String(s || '').trim().replace(/^'/, '');
        if (!t) return '';
        let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
        if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
        m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
        if (m) {
            const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
            const [mo, d] = dayFirst ? [+m[2], +m[1]] : [+m[1], +m[2]];
            return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : '';
        }
        // "Oct 14, 2026", "14 October 2026", "Wednesday, October 14, 2026"
        const words = t.toLowerCase().replace(/,/g, ' ').split(/\s+/);
        const mi = words.findIndex((w) => MONTHS.includes(w.slice(0, 3)));
        const nums = words.filter((w) => /^\d+(st|nd|rd|th)?$/.test(w)).map((w) => parseInt(w, 10));
        if (mi >= 0 && nums.length) {
            const d = nums.find((n) => n <= 31);
            const y = nums.find((n) => n > 31) || new Date().getFullYear();
            if (d) return `${y}-${pad(MONTHS.indexOf(words[mi].slice(0, 3)) + 1)}-${pad(d)}`;
        }
        return '';
    }

    /** A time as people type it -> "HH:MM", or ''. "9", "9am", "9:30 PM", "17:30", "noon". */
    function parseTimeText(s) {
        const t = String(s || '').trim().toLowerCase().replace(/^'/, '').replace(/\./g, '');
        if (!t) return '';
        if (t === 'noon') return '12:00';
        if (t === 'midnight') return '00:00';
        const m = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm|a|p)?$/.exec(t);
        if (!m) return '';
        let h = +m[1];
        const min = m[2] ? +m[2] : 0;
        if (m[3]) { if (h === 12) h = 0; if (m[3][0] === 'p') h += 12; }
        return h <= 23 && min <= 59 ? `${pad(h)}:${pad(min)}` : '';
    }

    const yes = (s) => /^(y|yes|true|1|x|all day|✓|✔)$/i.test(String(s || '').trim());

    /**
     * Pasted or uploaded text -> what importing it would do, row by row, without doing it:
     *   { rows: [{ line, status: 'new'|'update'|'same'|'error', title, message, command }], header }
     * A row whose ID is in the calendar updates that event (only the columns given); any
     * other row is a new event. Nothing is ever removed by an import.
     *   opts.labels    color names (index 0 = color 1), matched case-insensitively
     *   opts.dayFirst  read 7/1/2026 as 7 January
     */
    function planImport(text, events, opts = {}) {
        const { rows } = parseDelimited(text);
        if (!rows.length) return { rows: [], header: null };
        const header = headerMap(rows[0]);
        const map = header || DEFAULT_ORDER;
        const body = header ? rows.slice(1) : rows;
        const labels = (opts.labels || []).map(norm);
        const byKey = new Map((events || []).map((e) => [keyOf(e), e]));
        const findExisting = (id) => {
            const s = String(id || '').trim();
            if (!s) return null;
            if (byKey.has(s)) return byKey.get(s);
            if (byKey.has(s + '|')) return byKey.get(s + '|');
            return null;
        };
        const out = [];
        body.forEach((cells, i) => {
            const line = i + (header ? 2 : 1);
            const get = (f) => { const at = map.indexOf(f); return at >= 0 && at < cells.length ? String(cells[at]).replace(/^'(?=[=+\-@])/, '') : undefined; };
            const has = (f) => get(f) !== undefined && String(get(f)).trim() !== '';
            const existing = findExisting(get('id'));
            const title = (get('title') || '').trim();

            // Dates: a date column may carry a time too ("2026-10-14 09:00").
            const split = (v) => { const s = String(v || '').trim(); const m = /^(.*?\d)[ T](\d{1,2}(?::\d{2})?(?::\d{2})?\s*(?:am|pm|a|p)?)$/i.exec(s); return m ? [m[1], m[2]] : [s, '']; };
            const [sd, st0] = split(get('startDate'));
            const [ed, et0] = split(get('endDate'));
            const startDate = parseDateText(sd, opts.dayFirst);
            const endDate = parseDateText(ed, opts.dayFirst) || startDate;
            const startTime = parseTimeText(get('startTime') || st0);
            const endTime = parseTimeText(get('endTime') || et0);
            const allDay = has('isAllDay') ? yes(get('isAllDay')) : !startTime;

            let type;
            if (has('type')) {
                const v = norm(get('type'));
                const n = parseInt(v, 10);
                type = String(n) === v && n >= 1 && n <= Math.max(labels.length, 1) ? n : (labels.indexOf(v) + 1 || undefined);
            }
            // The exact rule column wins, unless the Repeat words were edited away from it
            // (someone typed "Monthly" over an exported "Weekly on Wed" in a spreadsheet).
            let rule;
            const ruleCol = has('rule') ? String(get('rule')).trim() : null;
            if (ruleCol !== null && (!has('repeat') || norm(get('repeat')) === norm(repeatSummary(ruleCol)))) rule = ruleCol;
            else if (has('repeat')) {
                const w = norm(get('repeat'));
                if (/^(none|never|no|-)$/.test(w)) rule = '';
                else {
                    const preset = ['daily', 'weekly', 'monthly', 'yearly'].find((p) => w.startsWith(p));
                    // An exported summary ("Weekly on Mon, Wed") of an unchanged event keeps its rule.
                    if (existing && w === norm(repeatSummary(existing.recurrencerule))) rule = undefined;
                    else if (preset && !w.includes(' on ') && !w.includes(',')) rule = 'PRESET:' + preset.toUpperCase();
                }
            }

            const fail = (message) => out.push({ line, status: 'error', title: title || '(no title)', message });

            if (!existing) {
                if (!title) return fail('No title');
                if (!startDate) return fail(has('startDate') ? `Can't read the date "${get('startDate')}"` : 'No date');
                let start, end;
                if (allDay) {
                    const s = localDate(startDate), e = localDate(endDate) || s;
                    if (e < s) return fail('The end is before the start');
                    start = allDayStart(s); end = allDayEnd(e);
                } else {
                    const s = localDate(startDate, startTime);
                    let e = endTime ? localDate(endDate, endTime) : new Date(s.getTime() + 3600000);
                    if (e < s) return fail('The end is before the start');
                    start = s.toISOString(); end = e.toISOString();
                }
                const event = { title, start, end, isAllDay: allDay, type: type || 1, description: get('description') || '' };
                if (rule && rule.startsWith('PRESET:')) event.recurrencerule = presetRule(rule.slice(7), allDay ? localDate(startDate) : new Date(start));
                else if (rule) event.recurrencerule = rule;
                const warn = has('type') && !type ? `Unknown color "${get('type')}", used the first` : '';
                return out.push({ line, status: 'new', title, message: warn, command: { type: 'add', event } });
            }

            // An update: only what the row says, compared with what is stored.
            const changes = {};
            if (has('title') && title !== existing.title) changes.title = title;
            if (get('description') !== undefined && get('description') !== (existing.description || '')) changes.description = get('description');
            if (type && type !== (parseInt(existing.type, 10) || 1)) changes.type = type;
            if (startDate) {
                const cur = toRow(existing);
                const sameWhen = startDate === cur.startDate && endDate === cur.endDate && allDay === cur.isAllDay
                    && (allDay || (startTime === cur.startTime && (endTime || cur.endTime) === cur.endTime));
                if (!sameWhen) {
                    if (allDay) {
                        const s = localDate(startDate), e = localDate(endDate) || s;
                        if (e < s) return fail('The end is before the start');
                        Object.assign(changes, { isAllDay: true, start: allDayStart(s), end: allDayEnd(e) });
                    } else {
                        const s = localDate(startDate, startTime);
                        const e = endTime ? localDate(endDate, endTime) : new Date(s.getTime() + (new Date(existing.end) - new Date(existing.start) || 3600000));
                        if (!s || !e) return fail("Can't read the date");
                        if (e < s) return fail('The end is before the start');
                        Object.assign(changes, { isAllDay: false, start: s.toISOString(), end: e.toISOString() });
                    }
                }
            }
            if (rule !== undefined && blank(existing.recurrenceID)) {
                const next = rule.startsWith('PRESET:') ? presetRule(rule.slice(7), range(existing).start) : rule;
                if (repeatPreset(next) !== repeatPreset(existing.recurrencerule) || (repeatPreset(next) === 'CUSTOM' && next !== existing.recurrencerule)) changes.recurrencerule = next;
            }
            if (!Object.keys(changes).length) return out.push({ line, status: 'same', title: existing.title });
            // A series' skipped dates and edited occurrences are stamped with its start (see
            // editCommands): a new date or time for such a series is not guessed at here.
            const series = blank(existing.recurrenceID) && !blank(existing.recurrencerule);
            if (series && ('start' in changes || 'isAllDay' in changes) && hasExceptions(events, existing) && !('recurrencerule' in changes)) {
                return out.push({ line, status: 'error', title: existing.title, message: 'Repeats, with changed or skipped dates: change its date or time in the calendar' });
            }
            const update = { type: 'update', key: keyOf(existing), changes };
            const drop = series && 'recurrencerule' in changes ? occurrencesOf(events, existing).map((x) => ({ type: 'remove', key: keyOf(x) })) : [];
            if (drop.length || (series && 'recurrencerule' in changes)) changes.recurrenceException = null;
            out.push({ line, status: 'update', title: existing.title, message: Object.keys(changes).filter((k) => k !== 'end' && k !== 'recurrenceException').join(', '),
                command: drop.length ? { type: 'batch', commands: [...drop, update] } : update });
        });
        return { rows: out, header: header ? rows[0] : null };
    }

    const EventTableModel = {
        toRow, range, cellChanges, editCommands, shiftChanges, shiftCommands, removeCommands, occurrencesOf,
        repeatSummary, repeatPreset, presetRule, toDelimited, parseDelimited, planImport,
        parseDateText, parseTimeText, keyOf, COLUMNS, CellError, ymd,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = EventTableModel;
    else root.EventTableModel = EventTableModel;
})(typeof window !== 'undefined' ? window : globalThis);
