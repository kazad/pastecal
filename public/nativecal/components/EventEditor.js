const EventEditor = {
    template: /* html */ `
        <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50" @click.self="close">
            <div class="bg-1 rounded-lg shadow-xl w-full max-w-md mx-4 overflow-hidden flex flex-col max-h-[90vh]">
                <!-- Header -->
                <div class="px-4 py-3 border-b border-color-default flex justify-between items-center bg-2">
                    <h3 class="font-bold text-color-2">{{ isNew ? 'New Event' : 'Edit Event' }}</h3>
                    <button @click="close" data-testid="editor-close" class="text-color-1 hover:text-color-2 transition-colors">
                        <icon name="close" class="w-5 h-5"></icon>
                    </button>
                </div>

                <!-- Body -->
                <div class="p-4 overflow-y-auto flex-1 bg-1">
                    <div class="mb-4">
                        <input v-model="localEvent.title" type="text" placeholder="Add title"
                               data-testid="editor-title"
                               class="w-full text-xl font-semibold border-b-2 border-color-default focus:border-blue-500 focus:outline-none pb-1 placeholder-gray-400 bg-1 text-color-2"
                               ref="titleInput">
                    </div>

                    <div class="grid grid-cols-2 gap-4 mb-4">
                        <div class="col-span-2 flex items-center mb-2">
                            <input type="checkbox" id="isAllDay" v-model="localEvent.isAllDay" class="mr-2 accent-blue-600">
                            <label for="isAllDay" class="text-sm text-color-2">All Day</label>
                        </div>
                        <div>
                            <label class="block text-xs font-medium text-color-1 uppercase mb-1">Start</label>
                            <!-- Separate inputs to avoid type mismatch warnings -->
                            <input v-if="localEvent.isAllDay" type="date" v-model="formattedStart"
                                   class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                            <input v-else type="datetime-local" v-model="formattedStart"
                                   class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                        </div>
                        <div>
                            <label class="block text-xs font-medium text-color-1 uppercase mb-1">End</label>
                            <input v-if="localEvent.isAllDay" type="date" v-model="formattedEnd"
                                   class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                            <input v-else type="datetime-local" v-model="formattedEnd"
                                   class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                        </div>
                    </div>

                    <!-- Recurrence -->
                    <div class="mb-4">
                         <div class="flex gap-4 mb-2">
                            <div class="flex-1">
                                <label class="block text-xs font-medium text-color-1 uppercase mb-1">Repeat</label>
                                <select v-model="recurrenceFreq" data-testid="editor-repeat" class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                                    <option value="">Does not repeat</option>
                                    <option value="DAILY">Daily</option>
                                    <option value="WEEKLY">Weekly</option>
                                    <option value="MONTHLY">Monthly</option>
                                    <option value="YEARLY">Yearly</option>
                                </select>
                            </div>
                        </div>

                        <div v-if="recurrenceFreq">
                            <!-- Interval row -->
                            <div class="flex items-center gap-2 mb-3">
                                <label class="text-xs font-medium text-color-1 uppercase whitespace-nowrap">Every</label>
                                <input type="number" v-model="recurrenceInterval" min="1"
                                       class="w-16 p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                                <span class="text-sm text-color-2 lowercase">{{ getFreqLabel() }}</span>
                            </div>

                            <!-- BYDAY weekday pills (WEEKLY only) -->
                            <div v-if="recurrenceFreq === 'WEEKLY'" class="mb-3">
                                <label class="block text-xs font-medium text-color-1 uppercase mb-1">On days</label>
                                <div class="flex gap-1">
                                    <button v-for="day in weekdays" :key="day.code"
                                            type="button"
                                            @click="toggleWeekday(day.code)"
                                            class="w-8 h-8 rounded-full text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1"
                                            :class="selectedWeekdays.includes(day.code)
                                                ? 'bg-blue-600 text-white'
                                                : 'bg-transparent border border-color-default text-color-2 hover:border-blue-400'">
                                        {{ day.label }}
                                    </button>
                                </div>
                            </div>

                            <!-- End condition -->
                            <div>
                                <label class="block text-xs font-medium text-color-1 uppercase mb-1">Ends</label>
                                <div class="flex gap-3 mb-2">
                                    <label class="flex items-center gap-1 text-sm text-color-2 cursor-pointer">
                                        <input type="radio" v-model="endCondition" value="never" class="accent-blue-600"> Never
                                    </label>
                                    <label class="flex items-center gap-1 text-sm text-color-2 cursor-pointer">
                                        <input type="radio" v-model="endCondition" value="until" class="accent-blue-600"> On date
                                    </label>
                                    <label class="flex items-center gap-1 text-sm text-color-2 cursor-pointer">
                                        <input type="radio" v-model="endCondition" value="count" class="accent-blue-600"> After
                                    </label>
                                </div>
                                <div v-if="endCondition === 'until'">
                                    <input type="date" v-model="recurrenceUntil"
                                           class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                                </div>
                                <div v-if="endCondition === 'count'" class="flex items-center gap-2">
                                    <input type="number" v-model="recurrenceCount" min="1"
                                           class="w-20 p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-1 text-color-2">
                                    <span class="text-sm text-color-2">times</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="mb-4">
                        <label class="block text-xs font-medium text-color-1 uppercase mb-1">Color</label>
                        <div class="flex gap-2 flex-wrap">
                            <button v-for="(color, idx) in colors" :key="idx"
                                    type="button"
                                    @click="localEvent.type = idx + 1"
                                    class="w-6 h-6 rounded-full transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-gray-400"
                                    :class="{'ring-2 ring-offset-1 ring-black': localEvent.type === idx + 1}"
                                    :style="{ backgroundColor: color }">
                            </button>
                        </div>
                    </div>

                    <div class="mb-2">
                        <label class="block text-xs font-medium text-color-1 uppercase mb-1">Description</label>
                        <textarea v-model="localEvent.description" rows="3" placeholder="Add description"
                                  class="w-full p-2 border border-color-default rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none bg-1 text-color-2"></textarea>
                    </div>
                </div>

                <!-- Footer -->
                <div class="px-4 py-3 border-t border-color-default bg-2 flex justify-between items-center">
                    <button v-if="!isNew" @click="deleteEvent" data-testid="editor-delete" class="text-red-500 hover:text-red-700 text-sm font-medium px-3 py-2 rounded hover:bg-red-50 transition-colors">
                        Delete
                    </button>
                    <div v-else></div> <!-- Spacer -->

                    <div class="flex gap-2">
                        <button @click="close" data-testid="editor-cancel" class="px-4 py-2 text-sm font-medium text-color-2 hover:bg-1 rounded transition-colors">Cancel</button>
                        <button @click="save" data-testid="editor-save" class="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded shadow-sm transition-colors">Save</button>
                    </div>
                </div>
            </div>
        </div>
    `,
    props: {
        event: Object,
        visible: Boolean,
        colors: {
            type: Array,
            default: () => ["#3f51b5", "#e3165b", "#ff6652", "#4caf50", "#ff9800", "#03a9f4", "#9e9e9e", "#27282f"]
        }
    },
    emits: ['update:visible', 'save', 'delete'],
    /**
     * @param {EventEditorProps} props
     * @param {Object} context
     * @param {(event: string, ...args: any[]) => void} context.emit
     */
    setup(props, { emit }) {
        const { ref, watch, computed, nextTick } = Vue;
        const df = window.dateFns;

        const localEvent = ref({ ...props.event });
        const titleInput = ref(null);
        const recurrenceFreq = ref('');
        const recurrenceInterval = ref(1);
        // End condition: 'never' | 'until' | 'count'
        const endCondition = ref('never');
        const recurrenceUntil = ref('');
        const recurrenceCount = ref(1);
        // Selected BYDAY weekday codes, e.g. ['MO', 'WE']
        const selectedWeekdays = ref([]);

        // Weekday definitions in Su–Sa display order (matching rrule SU=0..SA=6)
        const weekdays = [
            { code: 'SU', label: 'S' },
            { code: 'MO', label: 'M' },
            { code: 'TU', label: 'T' },
            { code: 'WE', label: 'W' },
            { code: 'TH', label: 'T' },
            { code: 'FR', label: 'F' },
            { code: 'SA', label: 'S' },
        ];

        const isNew = computed(() => !props.event?.id || props.event.id.toString().startsWith('temp_'));

        // Format helpers
        const pad = (n) => n.toString().padStart(2, '0');

        const toDateTimeStr = (ts) => {
            if (!ts) return '';
            const d = new Date(ts);
            if (isNaN(d.getTime())) return '';
            return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        };

        const toDateStr = (ts) => {
            if (!ts) return '';
            const d = new Date(ts);
            if (isNaN(d.getTime())) return '';
            return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
        };

        // Return the rrule weekday code (SU, MO, … SA) for a JS Date
        const weekdayCodeFromDate = (ts) => {
            const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
            const d = new Date(ts);
            return isNaN(d.getTime()) ? 'MO' : codes[d.getDay()];
        };

        const formattedStart = ref('');
        const formattedEnd = ref('');

        const updateFormattedDates = () => {
             const start = localEvent.value.start;
             const end = localEvent.value.end;
             if (localEvent.value.isAllDay) {
                 formattedStart.value = toDateStr(start);
                 formattedEnd.value = toDateStr(end);
             } else {
                 formattedStart.value = toDateTimeStr(start);
                 formattedEnd.value = toDateTimeStr(end);
             }
        };

        const getFreqLabel = () => {
            if (!recurrenceFreq.value) return '';
            const labels = {
                'DAILY': 'Day(s)',
                'WEEKLY': 'Week(s)',
                'MONTHLY': 'Month(s)',
                'YEARLY': 'Year(s)'
            };
            return labels[recurrenceFreq.value] || '';
        };

        const toggleWeekday = (code) => {
            const idx = selectedWeekdays.value.indexOf(code);
            if (idx === -1) {
                selectedWeekdays.value = [...selectedWeekdays.value, code];
            } else {
                selectedWeekdays.value = selectedWeekdays.value.filter(c => c !== code);
            }
        };

        const parseRecurrence = (rule) => {
            recurrenceFreq.value = '';
            recurrenceUntil.value = '';
            recurrenceInterval.value = 1;
            endCondition.value = 'never';
            recurrenceCount.value = 1;
            selectedWeekdays.value = [];

            if (!rule || typeof rule !== 'string') return;

            // Sanitize: remove empty segments or double semicolons
            rule = rule.split(';').filter(part => part.trim() !== '').join(';');
            if (!rule) return;

            try {
                if (window.rrule && window.rrule.rrulestr) {
                    const rruleObj = window.rrule.rrulestr("RRULE:" + rule);
                    const options = rruleObj.options;

                    const freqs = ['YEARLY', 'MONTHLY', 'WEEKLY', 'DAILY', 'HOURLY', 'MINUTELY', 'SECONDLY'];
                    if (options.freq !== undefined && freqs[options.freq]) {
                        recurrenceFreq.value = freqs[options.freq];
                    }

                    if (options.interval) {
                        recurrenceInterval.value = options.interval;
                    }

                    // BYDAY: options.byweekday is array of Weekday objects with .weekday (0=MO..6=SA)
                    if (options.byweekday && options.byweekday.length > 0) {
                        // rrule.js Weekday indices: 0=MO,1=TU,2=WE,3=TH,4=FR,5=SA,6=SU
                        const rruleIdxToCode = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
                        selectedWeekdays.value = options.byweekday.map(wd => {
                            const idx = typeof wd === 'object' ? wd.weekday : wd;
                            return rruleIdxToCode[idx] || 'MO';
                        });
                    }

                    if (options.until) {
                        endCondition.value = 'until';
                        recurrenceUntil.value = toDateStr(options.until.getTime());
                    } else if (options.count) {
                        endCondition.value = 'count';
                        recurrenceCount.value = options.count;
                    } else {
                        endCondition.value = 'never';
                    }
                } else {
                    // Fallback regex parsing
                    const freqMatch = rule.match(/FREQ=([A-Z]+)/);
                    if (freqMatch) recurrenceFreq.value = freqMatch[1];

                    const intervalMatch = rule.match(/INTERVAL=([0-9]+)/);
                    if (intervalMatch) recurrenceInterval.value = parseInt(intervalMatch[1]);

                    const bydayMatch = rule.match(/BYDAY=([A-Z,]+)/);
                    if (bydayMatch) {
                        selectedWeekdays.value = bydayMatch[1].split(',').filter(Boolean);
                    }

                    const untilMatch = rule.match(/UNTIL=([0-9TZ]+)/);
                    if (untilMatch) {
                        endCondition.value = 'until';
                        const u = untilMatch[1];
                        const y = u.substring(0,4), m = u.substring(4,6), d = u.substring(6,8);
                        recurrenceUntil.value = `${y}-${m}-${d}`;
                    } else {
                        const countMatch = rule.match(/COUNT=([0-9]+)/);
                        if (countMatch) {
                            endCondition.value = 'count';
                            recurrenceCount.value = parseInt(countMatch[1]);
                        }
                    }
                }
            } catch (e) {
                console.warn("Failed to parse recurrence rule", e);
            }
        };

        watch(() => props.event, (newVal) => {
            if (newVal) {
                localEvent.value = { ...newVal, type: newVal.type || 1, isAllDay: !!newVal.isAllDay };
                updateFormattedDates();
                parseRecurrence(newVal.recurrencerule);
            }
        }, { deep: true, immediate: true });

        watch(() => localEvent.value.isAllDay, (newVal, oldVal) => {
            if (newVal === oldVal) return;

            let currentStart, currentEnd;

            if (oldVal) {
                // Was AllDay (Date string), switching to Time (DateTime string)
                // Treat Date string as local midnight
                currentStart = new Date(formattedStart.value + 'T00:00').getTime();
                currentEnd = new Date(formattedEnd.value + 'T00:00').getTime();
            } else {
                // Was Time (DateTime string), switching to AllDay (Date string)
                currentStart = new Date(formattedStart.value).getTime();
                currentEnd = new Date(formattedEnd.value).getTime();
            }

            if (!isNaN(currentStart)) localEvent.value.start = currentStart;
            if (!isNaN(currentEnd)) localEvent.value.end = currentEnd;

            updateFormattedDates();
        });

        watch(() => props.visible, (val) => {
            if (val) {
                nextTick(() => {
                    if (titleInput.value) titleInput.value.focus();
                });
            }
        });

        const save = () => {
            let startTs, endTs;

            if (localEvent.value.isAllDay) {
                startTs = new Date(formattedStart.value + 'T00:00').getTime();
                endTs = new Date(formattedEnd.value + 'T23:59:59.999').getTime();
            } else {
                startTs = new Date(formattedStart.value).getTime();
                endTs = new Date(formattedEnd.value).getTime();
            }

            if (isNaN(startTs) || isNaN(endTs)) {
                alert("Invalid dates");
                return;
            }

            if (endTs <= startTs) {
                alert("End time must be after start time");
                return;
            }

            // Build Recurrence Rule
            let rruleStr = "";
            if (recurrenceFreq.value) {
                rruleStr = `FREQ=${recurrenceFreq.value}`;

                if (recurrenceInterval.value && recurrenceInterval.value > 1) {
                    rruleStr += `;INTERVAL=${recurrenceInterval.value}`;
                }

                // BYDAY for weekly: use selectedWeekdays, fall back to event's start weekday
                if (recurrenceFreq.value === 'WEEKLY') {
                    let days = selectedWeekdays.value.slice();
                    if (days.length === 0) {
                        // Default to the weekday of the event start
                        days = [weekdayCodeFromDate(startTs)];
                    }
                    // Emit in Su–Sa order to match display order
                    const order = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
                    days.sort((a, b) => order.indexOf(a) - order.indexOf(b));
                    rruleStr += `;BYDAY=${days.join(',')}`;
                }

                // End condition — never emit both UNTIL and COUNT
                if (endCondition.value === 'until' && recurrenceUntil.value) {
                    // Format to YYYYMMDDTHHmmss (floating, no Z) — matches existing code
                    const uDate = new Date(recurrenceUntil.value + 'T23:59:59');
                    const y = uDate.getFullYear();
                    const m = pad(uDate.getMonth() + 1);
                    const d = pad(uDate.getDate());
                    rruleStr += `;UNTIL=${y}${m}${d}T235959`;
                } else if (endCondition.value === 'count' && recurrenceCount.value >= 1) {
                    rruleStr += `;COUNT=${recurrenceCount.value}`;
                }
                // 'never' → no UNTIL or COUNT appended
            }

            emit('save', {
                ...localEvent.value,
                start: startTs,
                end: endTs,
                title: localEvent.value.title || '(No Title)',
                recurrencerule: rruleStr
            });
        };

        const close = () => {
            emit('update:visible', false);
        };

        const deleteEvent = () => {
            if (confirm("Are you sure you want to delete this event?")) {
                emit('delete', localEvent.value.id);
            }
        };

        return {
            localEvent,
            isNew,
            formattedStart,
            formattedEnd,
            titleInput,
            recurrenceFreq,
            recurrenceInterval,
            endCondition,
            recurrenceUntil,
            recurrenceCount,
            selectedWeekdays,
            weekdays,
            getFreqLabel,
            toggleWeekday,
            save,
            close,
            deleteEvent
        };
    }
};
