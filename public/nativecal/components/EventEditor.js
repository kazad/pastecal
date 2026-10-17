/**
 * The event editor, laid out like Syncfusion's "New Event / Edit Event" dialog so it
 * is familiar: Title with the color button beside it, Start and End side by side,
 * All day, Repeat (which opens "Repeat every N ...", the weekday toggles and an end
 * rule), Description, then DELETE on the left and SAVE / CANCEL on the right.
 *
 * Writes exactly what the Syncfusion app writes, because both apps edit the same
 * calendars:
 *   - all-day: edited in the display shape (local midnight .. local 23:59:59.999 of the last
 *     day); app.js toStoredEvent writes it in the stored form (Event.allDayStoredRange)
 *   - repeat rules: "FREQ=WEEKLY;BYDAY=TU;INTERVAL=1;" -- Syncfusion's own form,
 *     UNTIL as a UTC stamp, COUNT as a number
 *   - times as ISO strings
 * The Timezone checkbox Syncfusion shows is left out on purpose: the app never
 * stores a timezone, so it would be a control that does nothing.
 */
/**
 * Date and time boxes that follow the Settings (Date format, Time format), as the Syncfusion
 * editor's pickers do -- browser <input type=date/time> follow the browser's locale instead.
 * They hold ISO "YYYY-MM-DD" and "HH:MM" and show/parse the chosen pattern; a native date
 * picker is one click away on the calendar button.
 */
const NcDateInput = {
    inheritAttrs: false,
    props: { modelValue: String, pattern: { type: String, default: 'yyyy-MM-dd' } },
    emits: ['update:modelValue'],
    computed: {
        text() { return this.fmt(this.modelValue); },
        placeholder() { return this.pattern; },
    },
    methods: {
        fmt(iso) {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
            if (!m) return '';
            const [, y, mo, d] = m;
            if (this.pattern === 'M/d/yy') return `${+mo}/${+d}/${y.slice(2)}`;
            if (this.pattern === 'dd/MM/yyyy') return `${d}/${mo}/${y}`;
            return `${y}-${mo}-${d}`;
        },
        parse(text) {
            const t = String(text || '').trim();
            let y, mo, d, m;
            if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
            else if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(t))) {
                const a = +m[1], b = +m[2]; y = +m[3]; if (y < 100) y += 2000;
                if (this.pattern === 'M/d/yy') { mo = a; d = b; } else { d = a; mo = b; }
            } else return null;
            const date = new Date(y, mo - 1, d);
            if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
            return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        },
        commit(e) {
            const iso = this.parse(e.target.value);
            if (iso) this.$emit('update:modelValue', iso);
            e.target.value = this.fmt(iso || this.modelValue);   // an unreadable entry goes back, as in a strict picker
        },
        openPicker() { try { this.$refs.pick.showPicker(); } catch (err) { this.$refs.pick.focus(); } },
    },
    template: `<span class="ne-datebox">
        <input type="text" class="ne-datetext" :value="text" :placeholder="placeholder" autocomplete="off" v-bind="$attrs" @change="commit">
        <button type="button" class="ne-calbtn" tabindex="-1" aria-label="Pick a date" @click="openPicker"><nc-icon name="calendar" :size="16"></nc-icon></button>
        <input ref="pick" type="date" class="ne-datepick" tabindex="-1" aria-hidden="true" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)">
    </span>`,
};
const NcTimeInput = {
    inheritAttrs: false,
    props: { modelValue: String, timeFormat: { type: String, default: '12' } },
    emits: ['update:modelValue'],
    computed: { text() { return this.fmt(this.modelValue); } },
    methods: {
        fmt(hhmm) {
            const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
            if (!m) return '';
            const h = +m[1], mi = m[2], pad = (n) => String(n).padStart(2, '0');
            if (this.timeFormat === '24') return `${pad(h)}:${mi}`;
            return `${pad(h % 12 || 12)}:${mi} ${h < 12 ? 'AM' : 'PM'}`;
        },
        parse(text) {
            const m = /^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?m?\.?$/i.exec(String(text || '').trim());
            if (!m) return null;
            let h = +m[1]; const mi = m[2] === undefined ? 0 : +m[2];
            if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0); }
            if (h > 23 || mi > 59) return null;
            return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
        },
        commit(e) {
            const v = this.parse(e.target.value);
            if (v) this.$emit('update:modelValue', v);
            e.target.value = this.fmt(v || this.modelValue);
        },
    },
    template: `<input type="text" class="ne-timetext" :value="text" :placeholder="timeFormat === '24' ? 'HH:mm' : 'hh:mm AM'" autocomplete="off" v-bind="$attrs" @change="commit">`,
};
if (typeof window !== 'undefined') { window.NcDateInput = NcDateInput; window.NcTimeInput = NcTimeInput; }

const EventEditor = {
    props: {
        event: Object,
        visible: Boolean,
        colors: { type: Array, default: () => [] },
        labels: { type: Array, default: () => [] },
        timeFormat: { type: String, default: '12' },
        dateFormat: { type: String, default: 'yyyy-MM-dd' },
    },
    components: { 'nc-date-input': NcDateInput, 'nc-time-input': NcTimeInput },
    emits: ['save', 'delete', 'update:visible'],
    data() {
        return {
            title: '', type: 1, description: '', isAllDay: false,
            startDate: '', startTime: '09:00', endDate: '', endTime: '10:00',
            freq: '', interval: 1, byDay: [], endMode: 'never', until: '', count: 10,
            monthType: 'day', monthDay: 1, monthPos: 1, monthWeekday: 0, yearMonth: 1,
            colorMenu: false, menuStyle: null, error: '',
            v2: typeof NcUx !== 'undefined' && NcUx.v2(),
        };
    },
    computed: {
        isNew() { return !this.event || !this.event.id; },
        // One occurrence of a series (a fresh "Edit Event" or an already-edited copy):
        // no Repeat controls, as in Syncfusion -- the series owns the rule.
        isOccurrence() { return !!(this.event && (this.event._occurrenceOf || this.event.recurrenceID)); },
        palette() { return this.colors.length ? this.colors : ['#3f51b5', '#e3165b', '#ff6652', '#4caf50', '#ff9800', '#03a9f4', '#9e9e9e', '#27282f']; },
        currentColor() { return this.palette[(this.type - 1) % this.palette.length]; },
        // The start as one number, for "end follows start". Uses the time field even
        // when All day hides it, so toggling All day never counts as moving the start.
        startStamp() { return new Date(`${this.startDate}T${this.startTime || '00:00'}`).getTime(); },
        unit() { return { DAILY: 'Day(s)', WEEKLY: 'Week(s)', MONTHLY: 'Month(s)', YEARLY: 'Year(s)' }[this.freq] || ''; },
    },
    mounted() {
        // A click anywhere outside the color menu closes it.
        this._onDown = (e) => { if (this.colorMenu && !e.target.closest('.ne-color')) this.colorMenu = false; };
        document.addEventListener('mousedown', this._onDown);
    },
    beforeUnmount() { document.removeEventListener('mousedown', this._onDown); },
    watch: {
        event: { handler() { this.load(); }, immediate: true },
        visible(v) { if (v) this.$nextTick(() => this.$refs.title && this.$refs.title.focus()); },
        // v2: move the start and the end moves with it, keeping the length (Google,
        // Apple). v1 leaves the end alone, as Syncfusion does.
        startStamp(now) {
            const was = this._lastStart; this._lastStart = now;
            if (!this.v2 || isNaN(now) || isNaN(was) || now === was || was === undefined) return;
            const end = new Date(new Date(`${this.endDate}T${this.endTime || '00:00'}`).getTime() + (now - was));
            if (isNaN(end)) return;
            this.endDate = this.dateStr(end); this.endTime = this.timeStr(end);
        },
        isAllDay(now, was) {
            if (now && !was && this.endDate < this.startDate) this.endDate = this.startDate;
        },
    },
    methods: {
        pad(n) { return String(n).padStart(2, '0'); },
        dateStr(d) { return `${d.getFullYear()}-${this.pad(d.getMonth() + 1)}-${this.pad(d.getDate())}`; },
        timeStr(d) { return `${this.pad(d.getHours())}:${this.pad(d.getMinutes())}`; },
        load() {
            const e = this.event || {};
            this.title = e.title || ''; this.type = Number(e.type) || 1; this.description = e.description || '';
            this.isAllDay = !!e.isAllDay; this.error = ''; this.colorMenu = false;
            let s = e.start ? new Date(e.start) : new Date(); let en = e.end ? new Date(e.end) : new Date(s.getTime() + 3600000);
            if (this.isAllDay) {
                // Read the stored instant as the day it stands for (nearest midnight), and
                // show the end INCLUSIVELY, as Syncfusion's dialog does.
                const day = (v) => Event.allDayToLocal(v);   // the same mapping as the grid, the feed and Syncfusion (+13h, so UTC+13 lands on the right day)
                s = day(s); en = day(en); if (en > s) en = new Date(en.getFullYear(), en.getMonth(), en.getDate() - 1);
            }
            this.startDate = this.dateStr(s); this.startTime = this.timeStr(s);
            this.endDate = this.dateStr(en); this.endTime = this.timeStr(en);
            this.parseRule(e.recurrencerule, s);
            // The date an UNTIL names, not the local date of its instant (see Event.ruleUntilDate);
            // and the rule as loaded, so saving with the repeat inputs untouched keeps it verbatim.
            if (this.until && typeof Event.ruleUntilDate === 'function') {
                this.until = Event.ruleUntilDate(e.recurrencerule, this.isAllDay) || this.until;
            }
            this._loaded = { rule: e.recurrencerule || '', sig: this.ruleSig() };
            this._lastStart = this.startStamp;   // loading an event is not "moving the start"
        },
        parseRule(rule, start) {
            this.freq = ''; this.interval = 1; this.byDay = [start.getDay()]; this.endMode = 'never'; this.until = ''; this.count = 10;
            // Monthly / yearly defaults come from the start date: "day 14", or "the second Wednesday".
            const nth = Math.ceil(start.getDate() / 7);
            this.monthType = 'day'; this.monthDay = start.getDate(); this.monthPos = nth > 4 ? -1 : nth;
            this.monthWeekday = start.getDay(); this.yearMonth = start.getMonth() + 1;
            if (!rule) return;
            const parts = Object.fromEntries(String(rule).replace(/^RRULE:/i, '').split(';').filter(p => p.includes('=')).map(p => p.split('=')));
            this.freq = parts.FREQ || '';
            this.interval = parseInt(parts.INTERVAL, 10) || 1;
            if (parts.BYDAY) {
                const map = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
                this.byDay = parts.BYDAY.split(',').map(d => map[d.replace(/^[+-]?\d+/, '')]).filter(n => n !== undefined);
                if (this.freq === 'MONTHLY' || this.freq === 'YEARLY') {
                    // "BYDAY=WE;BYSETPOS=2" (Syncfusion) or "BYDAY=2WE" (other apps)
                    const pre = /^([+-]?\d+)/.exec(parts.BYDAY.split(',')[0]);
                    const pos = parts.BYSETPOS !== undefined ? parseInt(parts.BYSETPOS, 10) : (pre ? parseInt(pre[1], 10) : NaN);
                    if (!isNaN(pos)) { this.monthType = 'daypos'; this.monthPos = pos > 4 ? -1 : pos; this.monthWeekday = this.byDay[0] ?? this.monthWeekday; }
                }
            }
            if (parts.BYMONTHDAY && (this.freq === 'MONTHLY' || this.freq === 'YEARLY')) { this.monthType = 'day'; this.monthDay = parseInt(parts.BYMONTHDAY, 10) || this.monthDay; }
            if (parts.BYMONTH && this.freq === 'YEARLY') this.yearMonth = parseInt(parts.BYMONTH, 10) || this.yearMonth;
            if (parts.UNTIL) {
                // A UTC stamp: show the LOCAL day it falls on.
                const u = parts.UNTIL, t = /T(\d{2})(\d{2})(\d{2})/.exec(u) || [0, '00', '00', '00'];
                const at = new Date(Date.UTC(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8), +t[1], +t[2], +t[3]));
                this.endMode = 'until'; this.until = /Z$/.test(u) ? this.dateStr(at) : `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}`;
            }
            else if (parts.COUNT) { this.endMode = 'count'; this.count = parseInt(parts.COUNT, 10) || 1; }
        },
        ruleSig() { return JSON.stringify([this.freq, this.interval, [...this.byDay].sort(), this.endMode, this.until, this.count, this.monthType, this.monthDay, this.monthPos, this.monthWeekday, this.yearMonth]); },
        toggleDay(d) {
            const i = this.byDay.indexOf(d);
            if (i >= 0) { if (this.byDay.length > 1) this.byDay.splice(i, 1); } else this.byDay.push(d);
        },
        buildRule() {
            if (!this.freq) return '';
            // Untouched inputs: keep the stored rule as it was (its BYDAY, UNTIL format and all).
            if (this._loaded && this._loaded.rule && this._loaded.sig === this.ruleSig()) return this._loaded.rule;
            let r = `FREQ=${this.freq};`;
            if (this.freq === 'WEEKLY') r += `BYDAY=${[...this.byDay].sort().map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',')};`;
            // Monthly / yearly, in Syncfusion's own forms:
            //   FREQ=MONTHLY;BYMONTHDAY=20;...   FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1;...
            //   FREQ=YEARLY;BYMONTHDAY=3;BYMONTH=3;...   FREQ=YEARLY;BYDAY=FR;BYSETPOS=-1;BYMONTH=6;...
            if (this.freq === 'MONTHLY' || this.freq === 'YEARLY') {
                if (this.monthType === 'daypos') r += `BYDAY=${['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][this.monthWeekday]};BYSETPOS=${this.monthPos};`;
                else r += `BYMONTHDAY=${Math.min(31, Math.max(1, parseInt(this.monthDay, 10) || 1))};`;
                if (this.freq === 'YEARLY') r += `BYMONTH=${this.yearMonth};`;
            }
            r += `INTERVAL=${Math.max(1, parseInt(this.interval, 10) || 1)};`;
            if (this.endMode === 'until' && this.until) {
                const [y, m, d] = this.until.split('-').map(Number);
                // All-day: the grid's format (Event.ruleUntilStamp); timed: end of that day, UTC.
                const grid = this.isAllDay && typeof Event.ruleUntilStamp === 'function' ? Event.ruleUntilStamp(this.until, true) : null;
                r += grid ? `UNTIL=${grid};` : `UNTIL=${new Date(y, m - 1, d, 23, 59, 59).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')};`;
            } else if (this.endMode === 'count') r += `COUNT=${Math.max(1, parseInt(this.count, 10) || 1)};`;
            return r;
        },
        save() {
            const [sy, sm, sd] = this.startDate.split('-').map(Number);
            const [ey, em, ed] = this.endDate.split('-').map(Number);
            let start, end;
            if (this.isAllDay) {
                start = new Date(sy, sm - 1, sd);
                // Display shape, as the grid emits it: local 23:59:59.999 of the LAST day. handleSaveEvent
                // turns it into the stored form (Event.allDayStoredRange); an exclusive end here would be
                // read as the last day and store the event a day too long.
                end = new Date(ey, em - 1, ed, 23, 59, 59, 999);
            } else {
                const [sh, smin] = this.startTime.split(':').map(Number), [eh, emin] = this.endTime.split(':').map(Number);
                start = new Date(sy, sm - 1, sd, sh, smin); end = new Date(ey, em - 1, ed, eh, emin);
            }
            if (isNaN(start) || isNaN(end)) { this.error = 'Please enter a valid start and end.'; return; }
            if (end <= start) { this.error = 'The end must be after the start.'; return; }
            this.$emit('save', {
                ...(this.event || {}),
                title: this.title.trim() || '(No title)', type: this.type, description: this.description,
                isAllDay: this.isAllDay, start: start.toISOString(), end: end.toISOString(),
                recurrencerule: this.isOccurrence ? (this.event.recurrencerule || '') : this.buildRule(),
            });
        },
        close() { this.$emit('update:visible', false); },
        pickColor(i) {
            this.type = i + 1; this.colorMenu = false;
            // Whether people categorize events at all decides if type labels/colors are worth building on.
            if (typeof track === 'function') track(a => a.featureUsed('event_type', 'popup'));
        },
        // v2 says "Category" (the word Settings uses: "+ Add category"); v1 keeps Syncfusion's "Type".
        label(i) {
            const l = this.labels[i];
            // The defaults are STORED as "Type 1".."Type 8"; v2 shows an unrenamed one as
            // "Category N". Names people chose ("Soccer") are shown as they are.
            if (this.v2 && (!l || /^Type \d+$/.test(l))) return 'Category ' + (i + 1);
            return l || ('Type ' + (i + 1));
        },
        // v2: the menu is placed against the window, so the editor's scrolling body cannot
        // clip it; it opens downward if it fits, else upward, and scrolls if it must.
        toggleColorMenu(e) {
            this.colorMenu = !this.colorMenu;
            if (!this.colorMenu || !this.v2) return;
            const r = e.currentTarget.getBoundingClientRect(), want = 44 + this.palette.length * 36;
            const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
            const down = below >= Math.min(want, 240) || below >= above;
            const room = Math.max(160, down ? below : above);
            this.menuStyle = { position: 'fixed', left: r.left + 'px', width: Math.max(r.width, 220) + 'px', maxHeight: Math.min(want, room) + 'px',
                ...(down ? { top: (r.bottom + 4) + 'px' } : { bottom: (window.innerHeight - r.top + 4) + 'px' }) };
        },
    },
    template: /* html */ `
<div v-if="visible" class="ne-overlay" @mousedown.self="close">
  <div class="ne-dialog" role="dialog" aria-modal="true" :aria-label="isNew ? 'New Event' : 'Edit Event'" data-testid="event-editor">
    <div class="ne-head">
      <h2>{{ v2 ? (isNew ? 'New event' : 'Edit event') : (isNew ? 'New Event' : 'Edit Event') }}</h2>
      <button class="ne-x" aria-label="Close" data-testid="editor-close" @click="close"><nc-icon name="x" :size="20"></nc-icon></button>
    </div>
    <div class="ne-body">
      <div class="ne-row ne-title-row">
        <label class="ne-field ne-grow"><span>Title</span>
          <input ref="title" v-model="title" data-testid="editor-title" @keydown.enter.prevent="save"></label>
        <div v-if="!v2" class="ne-color">
          <button class="ne-color-btn" :style="{ background: currentColor }" aria-label="Color" data-testid="editor-color" @click="colorMenu = !colorMenu"><nc-icon name="chevron-down" :size="16" :stroke-width="2.5"></nc-icon></button>
          <div v-if="colorMenu" class="ne-color-menu">
            <button v-for="(c, i) in palette" :key="i" :data-testid="'editor-color-' + (i + 1)" @click="pickColor(i)">
              <span class="sw" :style="{ background: c }"></span>{{ labels[i] || ('Type ' + (i + 1)) }}</button>
            <div class="ne-color-hint">Customize labels in Settings</div>
          </div>
        </div>
      </div>
      <!-- v2: the color as a labeled dropdown. The labels ("Soccer", "Practice") are the
           information, so the closed button names the current one and the open menu names
           them all -- swatches alone hid every label behind a click. -->
      <div v-if="v2" class="ne-field ne-colorfield"><span>Category</span>
        <div class="ne-color">
          <button type="button" class="ne-color2" aria-haspopup="listbox" :aria-expanded="colorMenu" data-testid="editor-color" @click="toggleColorMenu">
            <span class="sw" :style="{ background: currentColor }"></span>
            <span class="ne-color2-label" data-testid="editor-color-label">{{ label(type - 1) }}</span>
            <nc-icon name="chevron-down" :size="16"></nc-icon></button>
          <div v-if="colorMenu" class="ne-color-menu ne-color-menu2" :style="menuStyle" role="listbox" aria-label="Category">
            <button v-for="(c, i) in palette" :key="i" type="button" role="option" :aria-selected="type === i + 1"
              :data-testid="'editor-color-' + (i + 1)" @click="pickColor(i)">
              <span class="sw" :style="{ background: c }"></span><span class="lbl">{{ label(i) }}</span>
              <nc-icon v-if="type === i + 1" class="ck" name="check" :size="16" :stroke-width="2.5"></nc-icon></button>
            <div class="ne-color-hint">Edit categories in Settings</div>
          </div>
        </div>
      </div>
      <div class="ne-row">
        <label class="ne-field ne-grow"><span>Start</span>
          <div class="ne-dt"><nc-date-input v-model="startDate" :pattern="dateFormat" data-testid="editor-start-date"></nc-date-input><nc-time-input v-if="!isAllDay" v-model="startTime" :time-format="timeFormat" data-testid="editor-start-time"></nc-time-input></div></label>
        <label class="ne-field ne-grow"><span>End</span>
          <div class="ne-dt"><nc-date-input v-model="endDate" :pattern="dateFormat" data-testid="editor-end-date"></nc-date-input><nc-time-input v-if="!isAllDay" v-model="endTime" :time-format="timeFormat" data-testid="editor-end-time"></nc-time-input></div></label>
      </div>
      <label class="ne-check"><input type="checkbox" v-model="isAllDay" data-testid="editor-allday"> All day</label>
      <!-- v1: Syncfusion's two columns -- Repeat | Repeat every, then Repeat On | End.
           v2: the options stacked in a tinted panel under Repeat. Same fields. -->
      <div v-if="!isOccurrence" class="ne-rep">
        <label class="ne-field ne-rep-freq"><span>Repeat</span>
          <span class="ne-select"><select v-model="freq" data-testid="editor-repeat">
            <option value="">Never</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option></select></span></label>
        <div v-if="freq" class="ne-repeat" data-testid="editor-repeat-options">
          <label class="ne-field ne-rep-every"><span>Repeat every</span>
            <div class="ne-inline"><input type="number" min="1" v-model="interval" class="ne-num" data-testid="editor-interval"> {{ unit }}</div></label>
          <div v-if="freq === 'WEEKLY'" class="ne-field ne-rep-on"><span>Repeat On</span>
            <div class="ne-days">
              <button v-for="(n, d) in ['S','M','T','W','T','F','S']" :key="d" type="button" :class="{ on: byDay.includes(d) }" @click="toggleDay(d)">{{ n }}</button></div></div>
          <div v-if="freq === 'MONTHLY' || freq === 'YEARLY'" class="ne-monthon" data-testid="editor-month-on">
            <span class="ne-monthon-label">Repeat On</span>
            <span v-if="freq === 'YEARLY'" class="ne-select"><select v-model.number="yearMonth" data-testid="editor-year-month">
              <option v-for="(m, i) in ['January','February','March','April','May','June','July','August','September','October','November','December']" :key="m" :value="i + 1">{{ m }}</option></select></span>
            <label class="ne-radio"><input type="radio" value="day" v-model="monthType" data-testid="editor-month-type-day"> Day
              <input type="number" min="1" max="31" v-model.number="monthDay" class="ne-num" data-testid="editor-month-day" @input="monthType = 'day'"></label>
            <label class="ne-radio"><input type="radio" value="daypos" v-model="monthType" data-testid="editor-month-type-pos">
              <select v-model.number="monthPos" data-testid="editor-month-pos" @change="monthType = 'daypos'">
                <option :value="1">First</option><option :value="2">Second</option><option :value="3">Third</option><option :value="4">Fourth</option><option :value="-1">Last</option></select>
              <select v-model.number="monthWeekday" data-testid="editor-month-weekday" @change="monthType = 'daypos'">
                <option v-for="(w, i) in ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']" :key="w" :value="i">{{ w }}</option></select></label>
          </div>
          <div class="ne-rep-end">
            <label class="ne-field"><span>End</span>
              <span class="ne-select"><select v-model="endMode" data-testid="editor-end-mode"><option value="never">Never</option><option value="until">Until</option><option value="count">Count</option></select></span></label>
            <label v-if="endMode === 'until'" class="ne-field"><span>Until</span><nc-date-input v-model="until" :pattern="dateFormat" data-testid="editor-until"></nc-date-input></label>
            <label v-if="endMode === 'count'" class="ne-field"><span>Occurrences</span><input type="number" min="1" v-model="count" class="ne-num" data-testid="editor-count"></label>
          </div>
        </div>
      </div>
      <label class="ne-field"><span>Description</span>
        <textarea v-model="description" rows="3" data-testid="editor-description"></textarea></label>
      <p v-if="error" class="ne-error">{{ error }}</p>
    </div>
    <div class="ne-foot">
      <template v-if="v2">
        <button v-if="!isNew" class="ne-btn danger" data-testid="editor-delete" @click="$emit('delete', event.id)">Delete</button>
        <span class="ne-spacer"></span>
        <button class="ne-btn" data-testid="editor-cancel" @click="close">Cancel</button>
        <button class="ne-btn filled" data-testid="editor-save" @click="save">Save</button>
      </template>
      <template v-else>
        <button v-if="!isNew" class="ne-btn" data-testid="editor-delete" @click="$emit('delete', event.id)">DELETE</button>
        <span class="ne-spacer"></span>
        <button class="ne-btn primary" data-testid="editor-save" @click="save">SAVE</button>
        <button class="ne-btn" data-testid="editor-cancel" @click="close">CANCEL</button>
      </template>
    </div>
  </div>
</div>`,
};
if (typeof window !== 'undefined') window.EventEditor = EventEditor;
