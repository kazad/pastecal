// EventTable Component -- the Table view: the calendar as a spreadsheet, one row per event.
//
// It never saves anything itself. Every edit, bulk change, delete and import becomes an
// EventStore command and is emitted as `command`; app.js dispatches it through the same
// store as the grid (tableCommand), so undo, Recent changes and live sync behave exactly as
// they do for a drag on the calendar. The rules for what a cell edit or a paste MEANS live
// in services/EventTableModel.js, which is unit-tested.
//
// Keyboard: arrows move, Enter or typing edits, Enter/Tab commits, Escape cancels; Space
// selects a row, Shift+arrows extend, Cmd/Ctrl+A selects all, Delete removes the selected
// rows; Cmd/Ctrl+C copies rows as a spreadsheet would, Cmd/Ctrl+V pastes (one value into the
// cell, rows from Sheets or Excel into the import preview). Phones get a list of cards.

const EventTable = {
    template: /* html */ `
    <section class="pc-table" :class="{ 'pc-table-phone': isPhone }" data-testid="event-table" aria-label="Events as a table">
        <div class="pc-table-bar">
            <template v-if="!selectedKeys.length">
                <input class="pc-table-search" type="search" v-model="query" placeholder="Search events" aria-label="Search events" data-testid="table-search">
                <div class="pc-seg" role="group" aria-label="Which events">
                    <button v-for="w in whens" :key="w.v" type="button" class="pc-seg-btn" :class="{ on: when === w.v }" :aria-pressed="String(when === w.v)" @click="when = w.v">{{ w.t }}</button>
                </div>
                <span class="pc-table-count" data-testid="table-count">{{ countText }}</span>
                <span class="pc-table-spacer"></span>
                <button v-if="canEdit" type="button" class="pc-table-btn" @click="openImport('')" data-testid="table-import">Import</button>
                <button type="button" class="pc-table-btn" @click="copyRows(rows)" title="Copy as rows for Google Sheets or Excel">Copy</button>
                <button type="button" class="pc-table-btn" @click="download(rows)" data-testid="table-download">Download CSV</button>
            </template>
            <template v-else>
                <strong class="pc-table-count" data-testid="table-selected">{{ selectedKeys.length }} selected</strong>
                <label class="pc-table-bulk-color">
                    <span class="sr-only">Color</span>
                    <select @change="bulkColor($event.target.value); $event.target.value = ''" data-testid="bulk-color" aria-label="Change color">
                        <option value="">Color…</option>
                        <option v-for="(c, i) in colors" :key="i" :value="i + 1">{{ labels[i] }}</option>
                    </select>
                </label>
                <span class="pc-table-shift" role="group" aria-label="Move dates">
                    <button type="button" class="pc-table-btn" @click="bulkShift(-1)" data-testid="bulk-shift-back">−1 day</button>
                    <button type="button" class="pc-table-btn" @click="bulkShift(1)" data-testid="bulk-shift-1">+1 day</button>
                    <button type="button" class="pc-table-btn" @click="bulkShift(7)" data-testid="bulk-shift-7">+1 week</button>
                </span>
                <button type="button" class="pc-table-btn" @click="copyRows(selectedRows)">Copy</button>
                <button type="button" class="pc-table-btn pc-table-danger" @click="bulkDelete" data-testid="bulk-delete">Delete</button>
                <span class="pc-table-spacer"></span>
                <button type="button" class="pc-table-btn pc-table-quiet" @click="clearSelection">Clear</button>
            </template>
        </div>

        <p v-if="hiddenCount" class="pc-table-note">{{ hiddenCount }} {{ hiddenCount === 1 ? 'event is' : 'events are' }} hidden by the color filter.</p>
        <p v-if="!canEdit" class="pc-table-note">View only. You can copy or download these events.</p>

        <!-- Desktop: the grid. role=grid so a screen reader announces rows and columns. -->
        <div v-if="!isPhone" class="pc-table-scroll" ref="scroll">
            <table class="pc-table-grid" role="grid" :aria-rowcount="rows.length" tabindex="0" ref="grid"
                   @keydown="onKey" @focus="onGridFocus" data-testid="table-grid">
                <thead>
                    <tr>
                        <th v-if="canEdit" class="pc-col-check"><input type="checkbox" :checked="allSelected" :indeterminate.prop="someSelected" @change="toggleAll" aria-label="Select all"></th>
                        <th v-for="col in columns" :key="col.key" :class="'pc-col-' + col.key" :aria-sort="sortKey === col.sort ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'">
                            <button type="button" @click="sortBy(col.sort)">{{ col.label }}<span v-if="sortKey === col.sort && columns.findIndex(x => x.sort === col.sort) === columns.indexOf(col)" aria-hidden="true">{{ sortDir > 0 ? ' ↑' : ' ↓' }}</span></button>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(row, r) in shownRows" :key="row.key" :class="{ 'pc-row-selected': selected[row.key] }" :data-key="row.key">
                        <td v-if="canEdit" class="pc-col-check"><input type="checkbox" :checked="!!selected[row.key]" @click="toggleRow(r, $event)" :aria-label="'Select ' + (row.title || 'event')" tabindex="-1"></td>
                        <td v-for="(col, c) in columns" :key="col.key" :class="['pc-col-' + col.key, { 'pc-cell-active': active.r === r && active.c === c, 'pc-cell-muted': isMuted(row, col.key) }]"
                            @mousedown="pick(r, c)" @dblclick="startEdit()" :data-col="col.key">
                            <template v-if="isEditing(row, col.key)">
                                <select v-if="col.key === 'type'" v-model="editing.value" class="pc-cell-input" ref="editor" @keydown.stop="onEditKey" @blur="commit()">
                                    <option v-for="(c2, i) in colors" :key="i" :value="i + 1">{{ labels[i] }}</option>
                                </select>
                                <select v-else-if="col.key === 'preset'" v-model="editing.value" class="pc-cell-input" ref="editor" @keydown.stop="onEditKey" @blur="commit()">
                                    <option v-for="p in presetOptions(row)" :key="p.v" :value="p.v">{{ p.t }}</option>
                                </select>
                                <input v-else :type="inputType(col.key)" v-model="editing.value" class="pc-cell-input" ref="editor" @keydown.stop="onEditKey" @blur="commit()" :aria-label="col.label">
                            </template>
                            <template v-else-if="col.key === 'type'"><span class="pc-swatch" :style="{ background: colors[row.type - 1] || colors[0] }"></span>{{ labels[row.type - 1] || labels[0] }}</template>
                            <template v-else-if="col.key === 'isAllDay'"><input type="checkbox" :checked="row.isAllDay" :disabled="!canEdit" tabindex="-1" @click.prevent="toggleAllDay(row)" :aria-label="'All day: ' + (row.title || 'event')"></template>
                            <template v-else-if="col.key === 'preset'">
                                <span class="pc-cell-text">{{ row.repeat || '—' }}</span>
                                <button v-if="row.recurring && canEdit" type="button" class="pc-cell-link" @click.stop="$emit('open', row.key)" title="Change how it repeats, in the calendar's editor">Edit</button>
                            </template>
                            <template v-else><span class="pc-cell-text">{{ display(row, col.key) }}</span></template>
                        </td>
                    </tr>
                    <tr v-if="!rows.length"><td :colspan="columns.length + (canEdit ? 1 : 0)" class="pc-table-empty">{{ events.length ? 'No events match.' : 'No events yet.' }}</td></tr>
                </tbody>
            </table>
            <button v-if="rows.length > limit" type="button" class="pc-table-more" @click="limit += 300">Show {{ Math.min(300, rows.length - limit) }} more of {{ rows.length }}</button>
        </div>

        <!-- Phone: one card per event; tap to edit its fields in place. -->
        <ul v-else class="pc-table-cards" data-testid="table-cards">
            <li v-for="row in shownRows" :key="row.key" class="pc-card" :class="{ 'pc-row-selected': selected[row.key], 'pc-card-open': expanded === row.key }">
                <div class="pc-card-head">
                    <input v-if="canEdit" type="checkbox" :checked="!!selected[row.key]" @change="toggleKey(row.key)" :aria-label="'Select ' + (row.title || 'event')">
                    <button type="button" class="pc-card-main" @click="expanded = expanded === row.key ? null : row.key" :aria-expanded="String(expanded === row.key)">
                        <span class="pc-swatch" :style="{ background: colors[row.type - 1] || colors[0] }"></span>
                        <span class="pc-card-text">
                            <span class="pc-card-title">{{ row.title || '(No title)' }}</span>
                            <span class="pc-card-when">{{ whenText(row) }}<template v-if="row.repeat"> · {{ row.repeat }}</template></span>
                        </span>
                    </button>
                </div>
                <div v-if="expanded === row.key && canEdit" class="pc-card-form">
                    <label>Title<input type="text" :value="row.title" @change="commitField(row, 'title', $event.target.value)"></label>
                    <div class="pc-card-pair">
                        <label>Date<input type="date" :value="row.startDate" @change="commitField(row, 'startDate', $event.target.value)"></label>
                        <label v-if="!row.isAllDay">Start<input type="time" :value="row.startTime" @change="commitField(row, 'startTime', $event.target.value)"></label>
                    </div>
                    <div class="pc-card-pair">
                        <label>End date<input type="date" :value="row.endDate" @change="commitField(row, 'endDate', $event.target.value)"></label>
                        <label v-if="!row.isAllDay">End<input type="time" :value="row.endTime" @change="commitField(row, 'endTime', $event.target.value)"></label>
                    </div>
                    <label class="pc-card-check"><input type="checkbox" :checked="row.isAllDay" @change="toggleAllDay(row)"> All day</label>
                    <div class="pc-card-pair">
                        <label>Color<select :value="row.type" @change="commitField(row, 'type', $event.target.value)"><option v-for="(c, i) in colors" :key="i" :value="i + 1">{{ labels[i] }}</option></select></label>
                        <label v-if="!row.occurrence">Repeat<select :value="row.preset" @change="commitField(row, 'preset', $event.target.value)"><option v-for="p in presetOptions(row)" :key="p.v" :value="p.v">{{ p.t }}</option></select></label>
                    </div>
                    <label>Notes<textarea rows="2" :value="row.description" @change="commitField(row, 'description', $event.target.value)"></textarea></label>
                </div>
            </li>
            <li v-if="!rows.length" class="pc-table-empty">{{ events.length ? 'No events match.' : 'No events yet.' }}</li>
            <li v-if="rows.length > limit"><button type="button" class="pc-table-more" @click="limit += 300">Show more</button></li>
        </ul>

        <form v-if="canEdit" class="pc-table-add" @submit.prevent="addTyped">
            <span class="pc-swatch" :style="{ background: colors[defaultType - 1] || colors[0] }" :title="'New events: ' + (labels[defaultType - 1] || '')"></span>
            <input type="text" v-model="addText" placeholder="Add an event, e.g. practice thu 5pm" aria-label="Add an event by typing" data-testid="table-add">
            <button type="submit" class="pc-table-btn" :disabled="!addText.trim()">Add</button>
        </form>

        <!-- Import preview: paste (or a file) -> what it will do, row by row -> one undoable change. -->
        <div v-if="importOpen" class="pc-modal pc-table-modal" role="dialog" aria-modal="true" aria-labelledby="pc-import-title" @keydown.esc.stop="importOpen = false" data-testid="import-dialog">
            <div class="pc-table-dialog">
                <h3 id="pc-import-title">Import events</h3>
                <p class="pc-table-help">Paste rows from Google Sheets, Excel or a CSV file. A header row is optional; without one,
                    columns are read as {{ columnHint }}. Rows with an ID from this calendar update that event; nothing is deleted.</p>
                <textarea v-model="importText" rows="5" ref="importBox" placeholder="Title	Date	Start time" aria-label="Rows to import" data-testid="import-text"></textarea>
                <label class="pc-table-file">Or choose a file <input type="file" accept=".csv,.tsv,.txt,text/csv" @change="readFile"></label>
                <div v-if="plan.rows.length" class="pc-table-preview">
                    <table>
                        <tbody>
                            <tr v-for="p in plan.rows.slice(0, 50)" :key="p.line" :class="'pc-plan-' + p.status">
                                <td class="pc-plan-status">{{ statusText[p.status] }}</td>
                                <td>{{ p.title }}</td>
                                <td class="pc-plan-msg">{{ p.message || previewWhen(p) }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <p v-if="plan.rows.length > 50" class="pc-table-help">and {{ plan.rows.length - 50 }} more rows</p>
                </div>
                <div class="pc-table-dialog-foot">
                    <span class="pc-table-help" data-testid="import-summary">{{ planSummary }}</span>
                    <span class="pc-table-spacer"></span>
                    <button type="button" class="pc-table-btn" @click="importOpen = false">Cancel</button>
                    <button type="button" class="pc-table-btn pc-table-primary" :disabled="!planCommands.length" @click="runImport" data-testid="import-run">{{ importButton }}</button>
                </div>
            </div>
        </div>
    </section>
    `,
    props: {
        events: { type: Array, default: () => [] },
        colors: { type: Array, default: () => [] },
        labels: { type: Array, default: () => [] },
        hidden: { type: Array, default: () => [] },       // colorFilters: false = that color is hidden
        canEdit: { type: Boolean, default: false },
        defaultType: { type: Number, default: 1 },       // the color new events start with (last used)
        dayFirst: { type: Boolean, default: false },     // read 7/1 as 7 January when importing
        timeFormat: { type: String, default: '12' },
        title: { type: String, default: 'calendar' },
    },
    emits: ['command', 'open', 'notify'],
    data() {
        return {
            query: '', when: 'all', sortKey: 'startMs', sortDir: 1, limit: 300,
            selected: {}, anchor: null, active: { r: 0, c: 0 }, editing: null,
            importOpen: false, importText: '', addText: '', expanded: null,
            isPhone: typeof window !== 'undefined' && window.innerWidth < 640,
            whens: [{ v: 'all', t: 'All' }, { v: 'upcoming', t: 'Upcoming' }, { v: 'past', t: 'Past' }],
            statusText: { new: 'New', update: 'Update', same: 'No change', error: "Can't read" },
        };
    },
    computed: {
        columns() {
            return [
                { key: 'type', label: 'Color', sort: 'type' },
                { key: 'title', label: 'Title', sort: 'title' },
                { key: 'startDate', label: 'Date', sort: 'startMs' },
                { key: 'startTime', label: 'Start', sort: 'startMs' },
                { key: 'endDate', label: 'End date', sort: 'endMs' },
                { key: 'endTime', label: 'End', sort: 'endMs' },
                { key: 'isAllDay', label: 'All day', sort: 'isAllDay' },
                { key: 'preset', label: 'Repeat', sort: 'repeat' },
                { key: 'description', label: 'Notes', sort: 'description' },
            ];
        },
        allRows() { return this.events.map((e) => EventTableModel.toRow(e, this.events)); },
        hiddenCount() { return this.allRows.filter((r) => this.hidden[r.type - 1] === false).length; },
        rows() {
            const q = this.query.trim().toLowerCase();
            const now = Date.now(), today = new Date(); today.setHours(0, 0, 0, 0);
            const ends = (r) => (r.isAllDay ? r.endMs + 86400000 : r.endMs);
            const repeatsOn = (r) => { const m = /UNTIL=(\d{8})/.exec(r.rule); return r.recurring && (!m || m[1] >= EventTableModel.ymd(today).replace(/-/g, '')); };
            const list = this.allRows.filter((r) => {
                if (this.hidden[r.type - 1] === false) return false;
                if (q && !`${r.title}\n${r.description}\n${r.repeat}`.toLowerCase().includes(q)) return false;
                if (this.when === 'upcoming') return ends(r) >= now || repeatsOn(r);
                if (this.when === 'past') return ends(r) < now && !repeatsOn(r);
                return true;
            });
            const k = this.sortKey, dir = this.sortDir;
            const val = (r) => (typeof r[k] === 'string' ? r[k].toLowerCase() : (r[k] === true ? 1 : r[k] === false ? 0 : r[k]));
            return list.sort((a, b) => {
                const x = val(a), y = val(b);
                if (x === y) return a.startMs - b.startMs;
                return (x > y ? 1 : -1) * dir;
            });
        },
        shownRows() { return this.rows.slice(0, this.limit); },
        selectedKeys() { return Object.keys(this.selected).filter((k) => this.selected[k]); },
        selectedRows() { return this.rows.filter((r) => this.selected[r.key]); },
        allSelected() { return this.rows.length > 0 && this.rows.every((r) => this.selected[r.key]); },
        someSelected() { return this.selectedKeys.length > 0 && !this.allSelected; },
        countText() {
            const n = this.rows.length;
            return `${n} ${n === 1 ? 'event' : 'events'}`;
        },
        columnHint() { return EventTableModel.COLUMNS.slice(0, 6).join(', ') + ', …'; },
        plan() {
            if (!this.importOpen || !this.importText.trim()) return { rows: [] };
            return EventTableModel.planImport(this.importText, this.events, { labels: this.labels, dayFirst: this.dayFirst });
        },
        planCommands() { return this.plan.rows.filter((p) => p.command).map((p) => p.command); },
        planCounts() {
            const c = { new: 0, update: 0, same: 0, error: 0 };
            for (const p of this.plan.rows) c[p.status]++;
            return c;
        },
        planSummary() {
            const c = this.planCounts, parts = [];
            if (c.new) parts.push(`${c.new} new`);
            if (c.update) parts.push(`${c.update} to update`);
            if (c.same) parts.push(`${c.same} unchanged`);
            if (c.error) parts.push(`${c.error} can't be read`);
            return parts.join(' · ');
        },
        importButton() {
            const c = this.planCounts;
            if (c.new && c.update) return `Add ${c.new}, update ${c.update}`;
            if (c.update) return `Update ${c.update}`;
            return `Add ${c.new || ''} ${c.new === 1 ? 'event' : 'events'}`.replace('  ', ' ');
        },
    },
    watch: {
        // A row deleted elsewhere (another editor, undo) leaves the selection.
        events() {
            const live = new Set(this.allRows.map((r) => r.key));
            for (const k of Object.keys(this.selected)) if (!live.has(k)) delete this.selected[k];
            if (this.active.r >= this.shownRows.length) this.active.r = Math.max(0, this.shownRows.length - 1);
        },
        canEdit(on) { if (!on) { this.editing = null; this.selected = {}; this.importOpen = false; } },
    },
    mounted() {
        this._onResize = () => { this.isPhone = window.innerWidth < 640; };
        this._onCopy = (e) => this.onClipboard(e, 'copy');
        this._onPaste = (e) => this.onClipboard(e, 'paste');
        window.addEventListener('resize', this._onResize);
        document.addEventListener('copy', this._onCopy);
        document.addEventListener('paste', this._onPaste);
        this.$nextTick(() => { if (this.$refs.grid) this.$refs.grid.focus({ preventScroll: true }); });
    },
    beforeUnmount() {
        window.removeEventListener('resize', this._onResize);
        document.removeEventListener('copy', this._onCopy);
        document.removeEventListener('paste', this._onPaste);
    },
    methods: {
        // ---- display -----------------------------------------------------------------
        fmtDate(ymd) {
            const d = ymd && new Date(ymd + 'T00:00:00');
            if (!d || isNaN(d)) return '';
            const opts = { weekday: 'short', month: 'short', day: 'numeric' };
            if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
            return d.toLocaleDateString(undefined, opts);
        },
        fmtTime(hm) {
            if (!hm) return '';
            if (this.timeFormat === '24') return hm;
            const [h, m] = hm.split(':').map(Number);
            return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
        },
        display(row, key) {
            if (key === 'startDate' || key === 'endDate') return this.fmtDate(row[key]);
            if (key === 'startTime' || key === 'endTime') return row.isAllDay ? '' : this.fmtTime(row[key]);
            if (key === 'title') return row.title || '(No title)';
            return row[key];
        },
        // The end date of a one-day event says nothing new; it is shown quietly.
        isMuted(row, key) { return (key === 'endDate' && row.endDate === row.startDate) || (key === 'title' && !row.title) || (key === 'preset' && row.occurrence); },
        whenText(row) {
            const d = this.fmtDate(row.startDate);
            if (row.isAllDay) return row.endDate !== row.startDate ? `${d} – ${this.fmtDate(row.endDate)}` : `${d}, all day`;
            return `${d} · ${this.fmtTime(row.startTime)}–${this.fmtTime(row.endTime)}${row.endDate !== row.startDate ? ' ' + this.fmtDate(row.endDate) : ''}`;
        },
        previewWhen(p) {
            const e = p.command && p.command.event;
            if (!e) return '';
            return this.whenText(EventTableModel.toRow(e));
        },
        presetOptions(row) {
            const d = new Date(row.startDate + 'T00:00:00');
            const day = isNaN(d) ? '' : d.toLocaleDateString(undefined, { weekday: 'long' });
            const opts = [{ v: '', t: 'Does not repeat' }, { v: 'DAILY', t: 'Daily' }, { v: 'WEEKLY', t: `Weekly on ${day}` },
                { v: 'MONTHLY', t: `Monthly on day ${isNaN(d) ? '' : d.getDate()}` }, { v: 'YEARLY', t: 'Yearly' }];
            if (row.preset === 'CUSTOM') opts.push({ v: 'CUSTOM', t: row.repeat });
            return opts;
        },
        inputType(key) { return key.endsWith('Date') ? 'date' : key.endsWith('Time') ? 'time' : 'text'; },
        isEditing(row, key) { return this.editing && this.editing.key === row.key && this.editing.field === key; },

        // ---- saving: everything goes out as a store command --------------------------
        stored(key) { return this.events.find((e) => EventTableModel.keyOf(e) === key); },
        send(command, label, kind) { this.$emit('command', { command, label, kind }); },
        commitField(row, field, value) {
            if (!this.canEdit) return false;
            const e = this.stored(row.key);
            if (!e) return false;
            let changes;
            try { changes = EventTableModel.cellChanges(e, field, value); } catch (err) {
                this.$emit('notify', err.message, 'error');
                return false;
            }
            if (!Object.keys(changes).length) return true;
            // Turning repeat off leaves nothing for the series' edited occurrences to belong to.
            const commands = [{ type: 'update', key: row.key, changes }];
            if (field === 'preset' && !value) commands.unshift(...EventTableModel.occurrencesOf(this.events, e).map((x) => ({ type: 'remove', key: EventTableModel.keyOf(x) })));
            const label = `Edited "${(e.title || 'event').trim()}"`;
            this.send(commands.length > 1 ? { type: 'batch', commands, label } : commands[0], label, 'edit');
            return true;
        },
        toggleAllDay(row) { if (this.canEdit) this.commitField(row, 'isAllDay', !row.isAllDay); },
        addTyped() {
            const text = this.addText.trim();
            if (!text) return;
            const p = (typeof Utils !== 'undefined' && Utils.parseHumanWrittenCalendar) ? (Utils.parseHumanWrittenCalendar(text) || {}) : {};
            let start = p.startDateTime, end = p.endDateTime, isAllDay = !!p.isAllDay;
            if (!start) {   // no date in it: today, all day, so it lands somewhere visible
                const t = new Date(); t.setHours(0, 0, 0, 0);
                start = t.toISOString(); end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).toISOString(); isAllDay = true;
            } else if (!end) end = new Date(new Date(start).getTime() + 3600000).toISOString();
            const title = (p.subject || text).trim();
            this.send({ type: 'add', event: { title, start, end, isAllDay, type: this.defaultType } }, `Added "${title}"`, 'add');
            this.addText = '';
        },

        // ---- bulk --------------------------------------------------------------------
        bulkColor(v) {
            const t = parseInt(v, 10);
            if (!t) return;
            const commands = this.selectedKeys.map((key) => ({ type: 'update', key, changes: { type: t } }));
            const label = `Changed the color of ${commands.length} ${commands.length === 1 ? 'event' : 'events'}`;
            this.send({ type: 'batch', commands, label }, label, 'bulk');
        },
        bulkShift(days) {
            const commands = EventTableModel.shiftCommands(this.events, this.selectedKeys, days);
            const n = this.selectedKeys.length;
            const label = `Moved ${n} ${n === 1 ? 'event' : 'events'} ${Math.abs(days) === 7 ? 'a week' : `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'}`} ${days > 0 ? 'later' : 'earlier'}`;
            this.send({ type: 'batch', commands, label }, label, 'bulk');
        },
        bulkDelete() {
            const keys = this.selectedKeys;
            if (!keys.length) return;
            const commands = EventTableModel.removeCommands(this.events, keys);
            const label = `Deleted ${keys.length} ${keys.length === 1 ? 'event' : 'events'}`;
            this.send({ type: 'batch', commands, label }, label, 'delete');
            this.selected = {};
        },

        // ---- selection ---------------------------------------------------------------
        toggleKey(key) { if (this.selected[key]) delete this.selected[key]; else this.selected[key] = true; },
        toggleRow(r, ev) {
            const row = this.shownRows[r];
            if (ev && ev.shiftKey && this.anchor !== null) {
                const [a, b] = [Math.min(this.anchor, r), Math.max(this.anchor, r)];
                for (let i = a; i <= b; i++) this.selected[this.shownRows[i].key] = true;
            } else this.toggleKey(row.key);
            this.anchor = r;
            this.active.r = r;
        },
        toggleAll() {
            if (this.allSelected) this.selected = {};
            else for (const r of this.rows) this.selected[r.key] = true;
        },
        clearSelection() { this.selected = {}; this.anchor = null; },

        // ---- keyboard ----------------------------------------------------------------
        pick(r, c) {
            if (this.editing && !(this.active.r === r && this.active.c === c)) this.commit();
            this.active = { r, c };
            if (this.$refs.grid && !this.editing) this.$nextTick(() => this.$refs.grid.focus({ preventScroll: true }));
        },
        onGridFocus() { if (!this.shownRows[this.active.r]) this.active = { r: 0, c: 0 }; },
        move(dr, dc, extend) {
            const rMax = this.shownRows.length - 1, cMax = this.columns.length - 1;
            if (rMax < 0) return;
            const from = this.active.r;
            this.active = { r: Math.min(rMax, Math.max(0, this.active.r + dr)), c: Math.min(cMax, Math.max(0, this.active.c + dc)) };
            if (extend && this.canEdit) {
                if (this.anchor === null) this.anchor = from;
                this.selected = {};
                const [a, b] = [Math.min(this.anchor, this.active.r), Math.max(this.anchor, this.active.r)];
                for (let i = a; i <= b; i++) this.selected[this.shownRows[i].key] = true;
            }
            this.$nextTick(() => {
                const cell = this.$el.querySelector('.pc-cell-active');
                if (cell) cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            });
        },
        onKey(e) {
            if (this.editing) return;
            const mod = e.metaKey || e.ctrlKey;
            const row = this.shownRows[this.active.r];
            const col = this.columns[this.active.c];
            const key = e.key;
            if (key === 'ArrowDown') { e.preventDefault(); this.move(1, 0, e.shiftKey); }
            else if (key === 'ArrowUp') { e.preventDefault(); this.move(-1, 0, e.shiftKey); }
            else if (key === 'ArrowRight' || (key === 'Tab' && !e.shiftKey)) { e.preventDefault(); this.move(0, 1); }
            else if (key === 'ArrowLeft' || (key === 'Tab' && e.shiftKey)) { e.preventDefault(); this.move(0, -1); }
            else if (key === 'Home') { e.preventDefault(); this.active = { r: mod ? 0 : this.active.r, c: 0 }; }
            else if (key === 'End') { e.preventDefault(); this.active = { r: mod ? this.shownRows.length - 1 : this.active.r, c: this.columns.length - 1 }; }
            else if (key === 'PageDown') { e.preventDefault(); this.move(15, 0); }
            else if (key === 'PageUp') { e.preventDefault(); this.move(-15, 0); }
            else if (mod && key.toLowerCase() === 'a' && this.canEdit) { e.preventDefault(); for (const r of this.rows) this.selected[r.key] = true; }
            else if (key === 'Escape' && this.selectedKeys.length) { e.preventDefault(); e.stopPropagation(); this.clearSelection(); }
            else if (!row || !this.canEdit) return;
            else if (key === ' ' ) { e.preventDefault(); if (col.key === 'isAllDay') this.toggleAllDay(row); else this.toggleRow(this.active.r); }
            else if ((key === 'Delete' || key === 'Backspace') && this.selectedKeys.length) { e.preventDefault(); this.bulkDelete(); }
            else if (key === 'Enter' || key === 'F2') {
                e.preventDefault();
                if (col.key === 'isAllDay') this.toggleAllDay(row);
                else this.startEdit();
            } else if (!mod && key.length === 1 && (col.key === 'title' || col.key === 'description')) {
                // Typing over a cell replaces it, as in a spreadsheet.
                e.preventDefault();
                this.startEdit(key);
            }
        },
        startEdit(initial) {
            const row = this.shownRows[this.active.r], col = this.columns[this.active.c];
            if (!row || !col || !this.canEdit || col.key === 'isAllDay') return;
            if (col.key === 'preset' && row.occurrence) return;
            if ((col.key === 'startTime' || col.key === 'endTime') && row.isAllDay) return;
            this.editing = { key: row.key, field: col.key, value: initial !== undefined ? initial : (col.key === 'type' ? row.type : row[col.key]), original: row[col.key] };
            this.$nextTick(() => {
                const el = Array.isArray(this.$refs.editor) ? this.$refs.editor[0] : this.$refs.editor;
                if (!el) return;
                el.focus();
                if (initial !== undefined && el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length);
            });
        },
        commit(dr = 0, dc = 0) {
            const ed = this.editing;
            if (!ed) return;
            this.editing = null;
            const row = this.allRows.find((r) => r.key === ed.key);
            if (row && String(ed.value) !== String(ed.original)) this.commitField(row, ed.field, ed.value);
            if (dr || dc) this.move(dr, dc);
            this.$nextTick(() => { if (this.$refs.grid) this.$refs.grid.focus({ preventScroll: true }); });
        },
        onEditKey(e) {
            if (e.key === 'Enter') { e.preventDefault(); this.commit(1, 0); }
            else if (e.key === 'Tab') { e.preventDefault(); this.commit(0, e.shiftKey ? -1 : 1); }
            else if (e.key === 'Escape') {
                e.preventDefault();
                this.editing = null;
                this.$nextTick(() => this.$refs.grid && this.$refs.grid.focus({ preventScroll: true }));
            }
        },
        sortBy(key) {
            if (this.sortKey === key) this.sortDir = -this.sortDir;
            else { this.sortKey = key; this.sortDir = 1; }
        },

        // ---- clipboard, import, export -----------------------------------------------
        onClipboard(e, kind) {
            const el = document.activeElement;
            if (!el || !this.$el.contains(el) || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || this.importOpen) return;
            if (kind === 'copy') {
                const rows = this.selectedRows.length ? this.selectedRows : [this.shownRows[this.active.r]].filter(Boolean);
                if (!rows.length) return;
                e.preventDefault();
                e.clipboardData.setData('text/plain', EventTableModel.toDelimited(rows, '\t', this.labels));
                this.$emit('notify', `Copied ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`, 'success');
                return;
            }
            if (!this.canEdit) return;
            const text = e.clipboardData.getData('text/plain') || '';
            if (!text.trim()) return;
            e.preventDefault();
            const row = this.shownRows[this.active.r], col = this.columns[this.active.c];
            // One value: into the active cell, read the way the column reads it.
            if (!/[\t\n]/.test(text.trim()) && row && col && col.key !== 'preset') {
                let v = text.trim();
                if (col.key.endsWith('Date')) v = EventTableModel.parseDateText(v, this.dayFirst);
                if (col.key.endsWith('Time')) v = EventTableModel.parseTimeText(v);
                if (col.key === 'type') { const i = this.labels.findIndex((l) => l.toLowerCase() === v.toLowerCase()); v = i >= 0 ? i + 1 : parseInt(v, 10); }
                if (col.key === 'isAllDay') v = /^(y|yes|true|1|x)$/i.test(v);
                if (v === '' || v === undefined || (col.key === 'type' && !v)) { this.$emit('notify', `Can't use "${text.trim()}" as ${col.label.toLowerCase()}`, 'error'); return; }
                this.commitField(row, col.key, v);
                return;
            }
            this.openImport(text);
        },
        openImport(text) {
            this.importText = text || '';
            this.importOpen = true;
            this.$nextTick(() => this.$refs.importBox && this.$refs.importBox.focus());
        },
        readFile(e) {
            const f = e.target.files && e.target.files[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => { this.importText = String(reader.result || ''); };
            reader.readAsText(f);
        },
        runImport() {
            const commands = this.planCommands;
            if (!commands.length) return;
            const c = this.planCounts;
            const label = [c.new ? `Imported ${c.new} ${c.new === 1 ? 'event' : 'events'}` : '', c.update ? `updated ${c.update}` : ''].filter(Boolean).join(', ');
            this.send({ type: 'batch', commands, label: label.charAt(0).toUpperCase() + label.slice(1) }, label.charAt(0).toUpperCase() + label.slice(1), 'import');
            this.importOpen = false;
            this.importText = '';
        },
        copyRows(rows) {
            const text = EventTableModel.toDelimited(rows, '\t', this.labels);
            const done = () => this.$emit('notify', `Copied ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}. Paste into Google Sheets or Excel.`, 'success');
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => this.$emit('notify', "Couldn't copy", 'error'));
        },
        download(rows) {
            const blob = new Blob(['﻿' + EventTableModel.toDelimited(rows, ',', this.labels)], { type: 'text/csv;charset=utf-8' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `${(this.title || 'calendar').replace(/[^\w\- ]+/g, '').trim() || 'calendar'}.csv`;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
        },
    },
};
