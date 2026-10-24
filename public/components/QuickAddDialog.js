// QuickAddDialog Component
// Single source of truth for parsing/creating events with natural language

const QuickAddDialog = {
    template: /* html */ `
        <div v-if="dialogVisible" 
                 class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                <div class="bg-1 rounded-lg shadow-xl p-6 w-full max-w-2xl mx-4">
                    <h3 class="text-lg font-semibold mb-4">Add Event by Typing</h3>
                    <form @submit.prevent="createEvent">
                        <div class="flex items-baseline gap-2 mb-1.5">
                            <span class="flex items-center justify-center shrink-0 h-5 w-5 rounded-full bg-blue-600 text-white text-xs font-bold">1</span>
                            <label for="qa-description" class="text-sm font-medium">Describe the event</label>
                        </div>
                        <textarea id="qa-description"
                                 v-model="description"
                                 aria-label="Event description"
                                 placeholder="Meet John tomorrow 2pm for 1 hour"
                                 rows="2"
                                 @keydown.enter.prevent="handleEnter"
                                 class="w-full p-2 bg-1 border border-color-default rounded-lg text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-blue-500">
                        </textarea>

                        <div class="flex items-baseline gap-2 mb-1.5">
                            <span class="flex items-center justify-center shrink-0 h-5 w-5 rounded-full bg-blue-600 text-white text-xs font-bold">2</span>
                            <label class="text-sm font-medium">Check the details</label>
                        </div>

                        <div class="rounded mb-4 flex flex-col gap-2 pl-7">
                            <div class="flex items-center gap-2">
                                <label for="qa-subject" class="w-14 shrink-0 text-sm opacity-70">Subject</label>
                                <input id="qa-subject"
                                       type="text"
                                       v-model="fields.subject"
                                       @input="pin('subject')"
                                       placeholder="Untitled Event"
                                       class="flex-1 min-w-0 p-2 bg-1 border border-color-default rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                            </div>

                            <div class="flex items-center gap-2">
                                <label for="qa-start-date" class="w-14 shrink-0 text-sm opacity-70">Start</label>
                                <input id="qa-start-date"
                                       type="date"
                                       v-model="fields.startDate"
                                       @input="pin('start')"
                                       aria-label="Start date"
                                       class="w-44 shrink-0 p-2 bg-1 border border-color-default rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                                <input type="time"
                                       v-model="fields.startTime"
                                       @input="pin('start')"
                                       aria-label="Start time"
                                       class="w-32 shrink-0 p-2 bg-1 border border-color-default rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                            </div>

                            <div class="flex items-center gap-2">
                                <label for="qa-end-date" class="w-14 shrink-0 text-sm opacity-70">End</label>
                                <input id="qa-end-date"
                                       type="date"
                                       v-model="fields.endDate"
                                       @input="pin('end')"
                                       aria-label="End date"
                                       class="w-44 shrink-0 p-2 bg-1 border border-color-default rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                                <input type="time"
                                       v-model="fields.endTime"
                                       @input="pin('end')"
                                       aria-label="End time"
                                       class="w-32 shrink-0 p-2 bg-1 border border-color-default rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                            </div>

                            <!-- Color. This dialog used to have none, so an event made here
                                 could only ever be the first color -- one of the two creation
                                 paths reported in #32 as "impossible to change colors". -->
                            <div v-if="colors.length" class="flex items-center gap-2">
                                <span class="w-14 shrink-0 text-sm opacity-70">Color</span>
                                <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Event color">
                                    <button v-for="(c, i) in colors" :key="i" type="button"
                                            role="radio" :aria-checked="type === i + 1"
                                            :aria-label="labels[i] || ('Type ' + (i + 1))"
                                            :title="labels[i] || ('Type ' + (i + 1))"
                                            :data-testid="'qa-color-' + (i + 1)"
                                            @click="type = i + 1"
                                            class="w-6 h-6 rounded-full transition-transform"
                                            :class="type === i + 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : 'hover:scale-110'"
                                            :style="{ backgroundColor: c }"></button>
                                </div>
                            </div>

                            <p v-if="isAllDay" class="text-sm opacity-70">All day</p>
                            <p v-if="endBeforeStart" class="text-sm text-red-500">End is before start.</p>
                            <!-- Say WHY Create is disabled. A greyed-out button with no reason
                                 is what #32 reported as "no way to save once you've written a
                                 description": the text had no date the parser could read, the
                                 date fields stayed empty, and nothing on screen said so. -->
                            <p v-else-if="fields.subject.trim() && !startDateTime"
                               data-testid="qa-needs-date" class="text-sm text-amber-600">
                                Add a date — type one (e.g. "tomorrow 2pm") or pick it under Start.
                            </p>
                        </div>

                        <div class="mb-4 text-sm">
                            <div class="text-xs text-color-1 mb-1.5">Examples</div>
                            <div class="flex flex-wrap gap-1.5">
                                <button type="button"
                                        v-for="ex in examples"
                                        :key="ex"
                                        @click="useExample(ex)"
                                        :title="'Use: ' + ex"
                                        class="text-left px-2.5 py-1 rounded-full border border-color-default text-color-2 font-mono text-xs hover:border-blue-500 hover:bg-[var(--bg-interactive-hover)] transition-colors">{{ ex }}</button>
                            </div>
                        </div>

                        <div class="flex justify-end gap-2">
                            <button type="button"
                                    @click="hideDialog"
                                    class="py-2.5 px-4 border border-color-default text-color-2 font-bold rounded-lg text-sm hover:bg-[var(--bg-interactive-hover)] transition-colors">
                                Cancel
                            </button>
                            <button type="submit"
                                    :disabled="!isValidEvent"
                                    class="py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-sm shadow-md transition-colors disabled:opacity-50 disabled:hover:bg-blue-600">
                                Create
                            </button>
                        </div>
                    </form>
                </div>
            </div>
    `,
    props: {
        mode: {
            type: String,
            default: 'desktop'
        },
        // The calendar's palette and labels, so the swatches match the grid and the
        // categories a calendar has added (up to 16) are all offered.
        colors: { type: Array, default: () => [] },
        labels: { type: Array, default: () => [] },
        // The color a new event starts with: the one last used on this calendar in this
        // browser (app.js newEventType), so typing "practice thu 5pm" three times in a row
        // makes three events of the same kind without a pick each time.
        defaultType: { type: Number, default: 1 }
    },
    data() {
        return {
            dialogVisible: false,
            description: '',
            fields: { subject: '', startDate: '', startTime: '', endDate: '', endTime: '' },
            type: 1,
            // A field is pinned once the user edits it directly; re-parsing skips pinned fields.
            pinned: { subject: false, start: false, end: false },
            // Each shows off a distinct capability: duration, explicit range,
            // numeric date, month-name date, multi-day span.
            examples: [
                'lunch tomorrow 2pm for 1 hour',
                'birthday party Sat 7pm to 11pm',
                'appointment 9/15 at 2:30pm',
                'workout 3pm May 20 for 90 minutes',
                'vacation dec 11 - dec 15'
            ]
        };
    },
    computed: {
        // Dates with no time on either end ("vacation dec 11 - dec 15") are all-day.
        isAllDay() {
            return !!this.fields.startDate && !this.fields.startTime && !this.fields.endTime;
        },
        // All-day events are stored as local midnight of their date, end exclusive (the
        // legacy format, see Event.allDayDateUTC); the End date input shows the last day.
        startDateTime() {
            if (this.isAllDay) return this.toLocalDate(this.fields.startDate, 0);
            return this.toISO(this.fields.startDate, this.fields.startTime);
        },
        endDateTime() {
            if (this.isAllDay) return this.toLocalDate(this.fields.endDate || this.fields.startDate, 1);
            return this.toISO(this.fields.endDate, this.fields.endTime);
        },
        endBeforeStart() {
            return !!(this.startDateTime && this.endDateTime &&
                new Date(this.endDateTime) < new Date(this.startDateTime));
        },
        isValidEvent() {
            return !!(this.fields.subject.trim() && this.startDateTime && !this.endBeforeStart);
        },
        // What actually gets saved. The parser returns a null end for anything without a
        // duration ("standup tomorrow 9am"), and an event with no end is discarded at the
        // write boundary -- it would sit on the grid looking saved until the next reload
        // and then be gone. Default to an hour rather than letting that happen.
        effectiveEndDateTime() {
            if (this.endDateTime) return this.endDateTime;
            if (!this.startDateTime) return null;
            const ms = new Date(this.startDateTime).getTime();
            return isNaN(ms) ? null : new Date(ms + 3600000).toISOString();
        }
    },
    watch: {
        description() {
            this.parseDescription();
        }
    },
    mounted() {
        // Listen globally so ESC closes the dialog wherever focus is
        window.addEventListener('keydown', this.handleKeydown);
    },
    beforeUnmount() {
        window.removeEventListener('keydown', this.handleKeydown);
    },
    methods: {
        showDialog() {
            this.type = this.defaultType;
            this.dialogVisible = true;
            this.$nextTick(() => {
                const ta = this.$el.querySelector('textarea');
                if (ta) ta.focus();
            });
        },
        hideDialog() {
            this.dialogVisible = false;
            this.description = '';
            this.fields = { subject: '', startDate: '', startTime: '', endDate: '', endTime: '' };
            this.pinned = { subject: false, start: false, end: false };
            this.type = this.defaultType;
        },
        parseDescription() {
            const parsed = Utils.parseHumanWrittenCalendar(this.description) || {};
            // Blank description: clear whatever the parser was driving, leave hand-edits alone.
            const empty = !this.description.trim();

            if (!this.pinned.subject) {
                this.fields.subject = empty ? '' : (parsed.subject || '');
            }
            const allDay = !empty && !!parsed.isAllDay;
            if (!this.pinned.start) {
                this.setDateTime('start', empty ? null : parsed.startDateTime, allDay);
            }
            if (!this.pinned.end) {
                let end = empty ? null : parsed.endDateTime;
                // The parser's all-day end is exclusive; show the last day instead.
                if (allDay && end) {
                    const d = new Date(end);
                    d.setDate(d.getDate() - 1);
                    end = d.toISOString();
                }
                this.setDateTime('end', end, allDay);
            }
        },
        // Split an ISO string into the local date/time strings the inputs expect.
        // dateOnly leaves the time blank, which is what marks the event all-day.
        setDateTime(which, isoString, dateOnly) {
            const d = isoString ? new Date(isoString) : null;
            const valid = d && !isNaN(d.getTime());
            const pad = (n) => String(n).padStart(2, '0');
            this.fields[which + 'Date'] = valid
                ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
                : '';
            this.fields[which + 'Time'] = valid && !dateOnly
                ? `${pad(d.getHours())}:${pad(d.getMinutes())}`
                : '';
        },
        // Combine the date/time inputs back into an ISO string, interpreted as local time.
        toISO(dateStr, timeStr) {
            if (!dateStr) return null;
            const [y, m, d] = dateStr.split('-').map(Number);
            const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
            const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
            return isNaN(dt.getTime()) ? null : dt.toISOString();
        },
        // "YYYY-MM-DD" + offset days -> local midnight as an ISO string, or null.
        toLocalDate(dateStr, offsetDays) {
            if (!dateStr) return null;
            const [y, m, d] = dateStr.split('-').map(Number);
            const dt = new Date(y, (m || 1) - 1, (d || 1) + offsetDays);
            return isNaN(dt.getTime()) ? null : dt.toISOString();
        },
        useExample(text) {
            // Start clean so the example parses into every field, not just unpinned ones.
            this.pinned = { subject: false, start: false, end: false };
            this.description = text;
            this.$nextTick(() => {
                const ta = this.$el.querySelector('textarea');
                if (ta) {
                    ta.focus();
                    ta.setSelectionRange(text.length, text.length);
                }
            });
        },
        pin(field) {
            this.pinned[field] = true;
        },
        createEvent() {
            if (!this.isValidEvent) return;
            // Deliberately not counted here. handleQuickAddEvent() in app.js owns
            // the event_added call: it has the calendar, so the count bucket is
            // right, and it runs through track() so a throwing helper can't stop
            // hideDialog() below and strand the dialog open with the event lost.
            this.$emit('event-created', {
                subject: this.fields.subject.trim(),
                type: this.type,
                startDateTime: this.startDateTime,
                endDateTime: this.effectiveEndDateTime,
                isAllDay: this.isAllDay
            });
            this.hideDialog();
        },
        handleEnter(event) {
            // If Shift key is not pressed, submit the form
            if (!event.shiftKey) {
                this.createEvent();
            }
        }
        ,
        handleKeydown(event) {
            // Support showing dialog via Cmd/Ctrl+E (kept parity with module version)
            if ((event.metaKey || event.ctrlKey) && event.key === 'e') {
                event.preventDefault();
                this.showDialog();
            }

            // Close the dialog when Escape is pressed
            if (event.key === 'Escape' && this.dialogVisible) {
                this.hideDialog();
            }
        }
    }
};
