const df = window.dateFns;

// ----------------------------------------------------------------
// Sub-Components
// ----------------------------------------------------------------

const CalendarToolbar = {
    template: /* html */ `
        <!-- flex-wrap: at narrow widths (embeds, split screens) the view switcher
             wraps to a second row instead of squeezing the title into a vertical
             stack of words. -->
        <div class="flex flex-wrap justify-between items-center gap-x-4 gap-y-2 p-3 border-b border-color-default bg-1 flex-shrink-0">
            <div class="flex items-center gap-4 min-w-0">
                <!-- Date Nav -->
                <div class="flex items-center bg-2 rounded-lg p-0.5 flex-shrink-0">
                    <button @click="$emit('prev')" data-testid="nav-prev" class="px-2 hover:bg-1 rounded-md h-7 flex items-center text-color-1 text-lg leading-none mb-0.5">&lsaquo;</button>
                    <button @click="$emit('today')" data-testid="nav-today" class="px-3 text-xs font-bold hover:bg-1 rounded-md h-7 text-color-2 uppercase tracking-wide">Today</button>
                    <button @click="$emit('next')" data-testid="nav-next" class="px-2 hover:bg-1 rounded-md h-7 flex items-center text-color-1 text-lg leading-none mb-0.5">&rsaquo;</button>
                </div>
                <!-- Date Range -->
                <div class="text-xl font-medium text-color-2 whitespace-nowrap truncate" data-testid="current-date-range">{{ currentTitle }}</div>
            </div>

            <!-- View Switcher -->
            <div class="flex bg-2 rounded-lg p-0.5 overflow-x-auto max-w-full">
                <button v-for="view in views"
                    :key="view"
                    @click="$emit('change-view', view)"
                    :data-testid="'view-' + view.toLowerCase()"
                    :class="['px-3 py-1 rounded-md text-xs font-medium transition-all whitespace-nowrap', currentView === view ? 'bg-1 text-blue-600 shadow-sm' : 'text-color-1 hover:text-color-2']">
                    {{ view === 'Custom' ? customLabel : view }}
                </button>
            </div>
        </div>
    `,
    props: ['currentTitle', 'currentView', 'views', 'customLabel'],
    emits: ['prev', 'next', 'today', 'change-view']
};

const MonthView = {
    template: /* html */ `
        <div class="h-full flex flex-col overflow-y-auto bg-1">
            <div class="grid grid-cols-7 border-b border-color-default bg-2">
                <div v-for="day in weekDays" :key="day" class="py-2 text-center text-sm font-semibold text-color-1 uppercase tracking-wide">
                    {{ day }}
                </div>
            </div>
            <div class="calendar-grid flex-1" data-testid="month-view-grid"
                 @mousedown="onGridMousedown($event)"
                 @mousemove="onGridMousemove($event)"
                 @mouseup="onGridMouseup($event)">
                <div v-for="(cell, idx) in cells" :key="idx"
                     class="calendar-cell relative group flex flex-col gap-1 cursor-pointer"
                     :class="{
                         'bg-disabled opacity-50': !cell.isCurrentMonth,
                         'bg-blue-50 dark:bg-blue-900': isToday(cell.date),
                         'ring-2 ring-blue-400 ring-inset': dragSelectActive && isDayInDragSelect(cell.date)
                     }"
                     :data-date="cell.date.toISOString()"
                     :data-testid="'month-cell-' + idx"
                     @click="$emit('create-event', cell.date, $event)">

                    <!-- G16: month-start marking — show "Jul 1" on 1st of month.
                         min-w-7 (not w-7) so the label can stretch instead of wrapping;
                         plain day numbers stay circular. -->
                    <span class="text-xs font-medium p-1 ml-auto rounded-full min-w-7 h-7 whitespace-nowrap flex items-center justify-center"
                          :class="isToday(cell.date) ? 'bg-blue-600 text-white' : 'text-color-2'">
                        <template v-if="cell.dayNumber === 1 && !isToday(cell.date)">
                            <span class="font-semibold text-[10px]">{{ cell.monthLabel }}</span>
                        </template>
                        <template v-else>{{ cell.dayNumber }}</template>
                    </span>

                    <!-- Ghost Event for Month View -->
                    <div v-if="creatingEvent && creatingEvent.isAllDay && isSameDay(cell.date, new Date(creatingEvent.start))"
                         class="px-1.5 py-0.5 text-xs rounded border-2 border-dashed border-gray-400 bg-2 text-color-1 font-medium select-none mb-1">
                         New Event
                    </div>

                    <!-- G4: show up to maxChips events; "+N more" for overflow -->
                    <template v-for="(item, chipIdx) in getCellDisplay(cell.date)" :key="item.isOverflow ? '__overflow__' : item.id">
                        <div v-if="item.isOverflow"
                             class="px-1.5 py-0.5 text-xs rounded cursor-pointer text-blue-600 font-medium hover:underline select-none"
                             @click.stop="openOverflow(cell.date, $event)">
                            +{{ item.count }} more
                        </div>
                        <div v-else
                             class="px-1.5 py-0.5 text-xs rounded truncate cursor-pointer shadow-sm border-l-2 hover:brightness-95 transition-all select-none"
                             :class="[{'is-dragging': dragState.eventId === item.id}, item.isContinuation ? 'rounded-l-none opacity-90' : '']"
                             :style="getEventStyle(item)"
                             :data-testid="'event-' + item.id"
                             @mousedown.stop="$emit('start-drag', item, $event, 'month-move')"
                             @click.stop="$emit('select-event', item, $event)">
                             <span v-if="item.isRecurringInstance">↻ </span>
                             <span v-if="item.isContinuation" class="opacity-60 mr-0.5">◂</span>
                             <span v-if="!item.isContinuation && timePrefix(item)" class="opacity-80 font-medium mr-1">{{ timePrefix(item) }}</span>
                             <span v-if="!item.isContinuation">{{ item.title }}</span>
                             <span v-else class="opacity-70">{{ item.title }}</span>
                        </div>
                    </template>
                </div>
            </div>

            <!-- G4: day-overflow popover (internal) -->
            <div v-if="overflowPopover.visible"
                 class="fixed z-[200] bg-1 border border-color-default rounded-xl shadow-xl p-3 min-w-[200px] max-w-[260px]"
                 :style="{ left: overflowPopover.x + 'px', top: overflowPopover.y + 'px' }"
                 @click.stop>
                <div class="text-xs font-semibold text-color-1 mb-2">{{ overflowPopover.label }}</div>
                <div v-for="evt in overflowPopover.events" :key="evt.id"
                     class="px-2 py-1 text-xs rounded truncate cursor-pointer mb-1 hover:brightness-90"
                     :style="getEventStyle(evt)"
                     @click.stop="closeOverflow(); $emit('select-event', evt, $event)">
                    <span v-if="timePrefix(evt)" class="opacity-80 font-medium mr-1">{{ timePrefix(evt) }}</span>{{ evt.title }}
                </div>
            </div>
        </div>
    `,
    props: ['cells', 'weekDays', 'dragState', 'getEventsForDate', 'getMultiDayEventsForDate', 'getEventStyle', 'isToday', 'creatingEvent', 'timeFormat', 'readOnly'],
    emits: ['create-event', 'start-drag', 'select-event', 'drag-select-create'],
    setup(props, { emit }) {
        const df = window.dateFns;
        const { ref } = Vue;
        const isSameDay = (d1, d2) => df.isSameDay(d1, d2);
        const MAX_CHIPS = 3;

        // G4: overflow popover state
        const overflowPopover = ref({ visible: false, x: 0, y: 0, events: [], label: '' });

        // G9: month drag-select state
        const dragSelectStart = ref(null);
        const dragSelectEnd = ref(null);
        const dragSelectActive = ref(false);
        const dragSelectMoved = ref(false);

        const isDayInDragSelect = (date) => {
            if (!dragSelectStart.value || !dragSelectEnd.value) return false;
            const a = dragSelectStart.value < dragSelectEnd.value ? dragSelectStart.value : dragSelectEnd.value;
            const b = dragSelectStart.value < dragSelectEnd.value ? dragSelectEnd.value : dragSelectStart.value;
            const d = df.startOfDay(date).getTime();
            return d >= a && d <= b;
        };

        const getCellFromEvent = (e) => {
            const el = e.target.closest('[data-date]');
            if (!el || !el.dataset.date) return null;
            return df.startOfDay(new Date(el.dataset.date));
        };

        const onGridMousedown = (e) => {
            if (props.readOnly) return;
            // only start drag-select from empty cell background (not chip/span clicks)
            // If the user clicked on an element that has [data-testid] starting with "event-"
            // or that is a descendant of such, skip drag-select (it's a chip).
            if (e.target.closest('[data-testid^="event-"]')) return;
            const day = getCellFromEvent(e);
            if (!day) return;
            dragSelectStart.value = day.getTime();
            dragSelectEnd.value = day.getTime();
            dragSelectActive.value = false;
            dragSelectMoved.value = false;
        };

        const onGridMousemove = (e) => {
            if (!dragSelectStart.value) return;
            const day = getCellFromEvent(e);
            if (!day) return;
            if (day.getTime() !== dragSelectEnd.value) {
                dragSelectMoved.value = true;
                dragSelectActive.value = true;
            }
            dragSelectEnd.value = day.getTime();
        };

        const onGridMouseup = (e) => {
            if (!dragSelectStart.value) return;
            if (dragSelectMoved.value && dragSelectActive.value) {
                // multi-day selection — emit create for range
                const a = Math.min(dragSelectStart.value, dragSelectEnd.value);
                const b = Math.max(dragSelectStart.value, dragSelectEnd.value);
                const start = a;
                const end = df.endOfDay(new Date(b)).getTime();
                dragSelectStart.value = null;
                dragSelectEnd.value = null;
                dragSelectActive.value = false;
                dragSelectMoved.value = false;
                emit('drag-select-create', { start, end, isAllDay: true, jsEvent: e });
            } else {
                dragSelectStart.value = null;
                dragSelectEnd.value = null;
                dragSelectActive.value = false;
                dragSelectMoved.value = false;
            }
        };

        // G4: capped chip list with +N more
        const getCellDisplay = (date) => {
            const events = props.getMultiDayEventsForDate
                ? props.getMultiDayEventsForDate(date)
                : props.getEventsForDate(date);
            if (events.length <= MAX_CHIPS) return events;
            const visible = events.slice(0, MAX_CHIPS);
            visible.push({ isOverflow: true, count: events.length - MAX_CHIPS });
            return visible;
        };

        const openOverflow = (date, e) => {
            const events = props.getMultiDayEventsForDate
                ? props.getMultiDayEventsForDate(date)
                : props.getEventsForDate(date);
            const rect = e.target.closest('.calendar-cell').getBoundingClientRect();
            overflowPopover.value = {
                visible: true,
                x: Math.min(rect.left, window.innerWidth - 280),
                y: Math.min(rect.bottom + 4, window.innerHeight - 300),
                events,
                label: df.format(date, 'MMMM d')
            };
            // close on outside click
            const close = (ev) => {
                if (!ev.target.closest('.overflow-popover-inner')) {
                    overflowPopover.value.visible = false;
                    window.removeEventListener('click', close);
                    window.removeEventListener('keydown', closeKey);
                }
            };
            const closeKey = (ev) => {
                if (ev.key === 'Escape') {
                    overflowPopover.value.visible = false;
                    window.removeEventListener('click', close);
                    window.removeEventListener('keydown', closeKey);
                }
            };
            setTimeout(() => {
                window.addEventListener('click', close);
                window.addEventListener('keydown', closeKey);
            }, 0);
        };
        const closeOverflow = () => { overflowPopover.value.visible = false; };

        // Timed events show their start time before the title (matches Syncfusion's
        // "12:00 PM Title" month-view chips). All-day events show title only.
        const timePrefix = (event) => {
            if (!event || event.isAllDay) return '';
            const d = new Date(event.start);
            if (isNaN(d.getTime())) return '';
            return props.timeFormat === '24' ? df.format(d, 'HH:mm') : df.format(d, 'h:mm a');
        };
        return { isSameDay, timePrefix, getCellDisplay, openOverflow, closeOverflow, overflowPopover, dragSelectActive, isDayInDragSelect, onGridMousedown, onGridMousemove, onGridMouseup };
    }
};

const TimeGridView = {
    template: /* html */ `
        <div class="h-full flex flex-col bg-1">
            <!-- Day/Weekday header row -->
            <div class="border-b border-color-default bg-1 flex-shrink-0 grid"
                 :style="{ gridTemplateColumns: '72px repeat(' + visibleDates.length + ', minmax(0, 1fr))' }">
                <div class="border-r border-color-default p-2"></div>
                <div v-for="(date, idx) in visibleDates" :key="idx"
                     class="p-2 text-center border-r border-color-default">
                    <div class="text-xs font-semibold text-color-1 uppercase">{{ dayName(date) }}</div>
                    <div class="text-xl font-light w-8 h-8 mx-auto rounded-full flex items-center justify-center text-color-2"
                         :class="{'bg-blue-600 text-white font-bold': isToday(date)}">
                        {{ date.getDate() }}
                    </div>
                </div>
            </div>

            <!-- G2: All-day strip between header and time grid -->
            <div v-if="allDayEvents"
                 class="border-b border-color-default bg-1 flex-shrink-0 grid allday-strip"
                 :style="{ gridTemplateColumns: '72px repeat(' + visibleDates.length + ', minmax(0, 1fr))' }">
                <div class="border-r border-color-default px-1 py-0.5 text-[10px] text-color-1 flex items-center justify-end pr-2 select-none">all-day</div>
                <!-- min-w-0 lets the 1fr track shrink below chip-text width; without it
                     a long all-day title expands its column past the day boundary. -->
                <div v-for="(date, idx) in visibleDates" :key="idx"
                     class="border-r border-color-default px-0.5 py-0.5 flex flex-col gap-0.5 min-h-[24px] min-w-0 overflow-hidden"
                     :data-date="date.toISOString()">
                    <div v-for="evt in getAllDayEventsForDate(date)" :key="evt.id"
                         class="px-1.5 py-0.5 text-[10px] rounded truncate cursor-pointer text-white select-none hover:brightness-90"
                         :style="getEventStyle(evt)"
                         @mousedown.stop="!readOnly && $emit('start-drag', evt, $event, 'month-move')"
                         @click.stop="$emit('select-event', evt, $event)">
                        <span v-if="evt.isRecurringInstance">↻ </span>{{ evt.title }}
                    </div>
                </div>
            </div>

            <div class="flex-1 overflow-y-auto relative bg-1" ref="timeScroll">
                <div class="time-grid relative"
                     :style="{ gridTemplateColumns: '72px repeat(' + visibleDates.length + ', minmax(0, 1fr))' }">

                    <div class="flex flex-col text-xs text-color-1 text-right pr-2 pt-[-0.5rem] bg-1 sticky left-0 z-10 border-r border-color-default">
                        <!-- Labels sit at the top of their own 50px row, just below the
                             hour line — same convention as the Syncfusion reference. No
                             margins/transforms: those either compound row heights (drift)
                             or push the first label out of the scrollport (clipping). -->
                        <div v-for="h in hourCount" :key="h" class="h-[50px] pt-0.5 whitespace-nowrap bg-1 select-none">
                            {{ formatTimeLabel(h - 1 + hourStart) }}
                        </div>
                    </div>

                    <div v-for="(date, idx) in visibleDates" :key="idx"
                         class="time-col relative"
                         :data-date="date.toISOString()"
                         @mousedown="onColMousedown(date, $event)"
                         @mousemove="onColMousemove(date, $event)"
                         @mouseup="onColMouseup(date, $event)"
                         @click="$emit('create-time-event', date, $event)">

                        <div v-for="h in hourCount" :key="h" class="hour-row pointer-events-none"></div>

                        <div v-if="isToday(date)" class="absolute w-full h-0.5 bg-red-500 z-30 pointer-events-none flex items-center"
                             :style="{ top: currentTimeTop + 'px' }">
                             <div class="w-2 h-2 bg-red-500 rounded-full -ml-1"></div>
                        </div>

                        <div v-if="dragState.isDragging && isSameDay(date, new Date(dragState.originalStart)) && dragState.action === 'time-move'"
                             class="absolute inset-x-1 rounded border-2 border-gray-400 border-dashed bg-2 opacity-60 pointer-events-none z-0"
                             :style="getGhostStyle()">
                        </div>

                        <!-- G9: time-grid drag-select highlight -->
                        <div v-if="dragSelect.active && isSameDay(date, dragSelect.date)"
                             class="absolute inset-x-0 bg-blue-200 dark:bg-blue-800 opacity-50 pointer-events-none z-5"
                             :style="getDragSelectStyle()">
                        </div>

                        <!-- Ghost Event for Time View -->
                        <div v-if="creatingEvent && !creatingEvent.isAllDay && isSameDay(date, new Date(creatingEvent.start))"
                             class="absolute inset-x-1 rounded border-2 border-dashed border-gray-400 bg-2 opacity-70 pointer-events-none z-20 flex items-center justify-center"
                             :style="getCreatingEventStyle(creatingEvent)">
                             <div class="text-xs text-color-1 font-medium">New Event</div>
                        </div>

                        <div v-for="event in getTimedEventsWithLayout(date)" :key="event.id"
                             class="event-card absolute p-1 text-xs inset-x-1 rounded overflow-hidden border-l-4"
                             :class="{
                                 'dragging-active': dragState.eventId === event.id && dragState.isDragging,
                                 'dragging-move-active': dragState.eventId === event.id && dragState.isDragging && dragState.action === 'time-move',
                                 'ring-2 ring-offset-1 ring-black': selectedEventId === event.id
                             }"
                             :style="[getEventStyle(event, true), getWeekEventPosition(event), { cursor: eventCursor }]"
                             :data-testid="'event-' + event.id"
                             @mousedown.stop="$emit('start-drag', event, $event, 'time-move')"
                             @click.stop="$emit('select-event', event, $event)">
                            <!-- G8: top resize handle -->
                            <div class="resize-handle-top absolute top-0 inset-x-0 h-2 z-20"
                                 @mousedown.stop="$emit('start-drag', event, $event, 'resize-top')"></div>
                            <!-- truncate: narrow columns must ellipsize, not wrap char-by-char -->
                            <div class="event-text-content min-w-0">
                                <div class="font-bold leading-tight truncate pointer-events-none"><span v-if="event.isRecurringInstance">↻ </span>{{ event.title }}</div>
                                <div class="opacity-75 text-[10px] truncate pointer-events-none">{{ formatTime(event.start) }} - {{ formatTime(event.end) }}</div>
                            </div>
                            <div class="resize-handle absolute bottom-0 inset-x-0 h-2 z-20"
                                 @mousedown.stop="$emit('start-drag', event, $event, 'resize')"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `,
    props: [
        'currentView', 'visibleDates', 'weekDays', 'isToday',
        'currentTimeTop', 'dragState', 'selectedEventId', 'eventCursor',
        'getEventsWithLayout', 'getAllDayEventsForDate', 'allDayEvents', 'getTimedEventsWithLayout',
        'getEventStyle', 'getWeekEventPosition', 'getGhostStyle', 'formatTime', 'isSameDay', 'timeFormat',
        'creatingEvent', 'hourStart', 'hourCount', 'readOnly'
    ],
    emits: ['create-time-event', 'start-drag', 'select-event', 'drag-select-create'],
    setup(props, { emit }) {
        const { ref } = Vue;
        // G9: time-grid drag-select state
        const dragSelect = ref({ active: false, date: null, startMin: 0, endMin: 0, moved: false });

        const minutesFromY = (y, el) => {
            const rect = el.getBoundingClientRect();
            const relY = y - rect.top;
            const totalMinutes = Math.floor(relY / 50 * 60 / 30) * 30;
            return Math.max(0, (props.hourStart || 0) * 60 + totalMinutes);
        };

        const onColMousedown = (date, e) => {
            if (props.readOnly) return;
            if (e.target.closest('.event-card') || e.target.closest('.resize-handle') || e.target.closest('.resize-handle-top')) return;
            if (e.button !== 0) return;
            const min = minutesFromY(e.clientY, e.currentTarget);
            dragSelect.value = { active: false, date, startMin: min, endMin: min + 30, moved: false };
        };

        const onColMousemove = (date, e) => {
            if (!dragSelect.value.date) return;
            const min = minutesFromY(e.clientY, e.currentTarget);
            if (min !== dragSelect.value.startMin) {
                dragSelect.value.moved = true;
                dragSelect.value.active = true;
            }
            dragSelect.value.endMin = Math.max(min, dragSelect.value.startMin + 30);
        };

        const onColMouseup = (date, e) => {
            if (!dragSelect.value.date) return;
            if (dragSelect.value.moved && dragSelect.value.active) {
                // emit a time-range create
                const base = window.dateFns.startOfDay(dragSelect.value.date);
                const startMs = base.getTime() + dragSelect.value.startMin * 60000;
                const endMs = base.getTime() + dragSelect.value.endMin * 60000;
                dragSelect.value = { active: false, date: null, startMin: 0, endMin: 0, moved: false };
                emit('drag-select-create', { start: startMs, end: endMs, isAllDay: false, jsEvent: e });
            } else {
                dragSelect.value = { active: false, date: null, startMin: 0, endMin: 0, moved: false };
            }
        };

        const getDragSelectStyle = () => {
            const topMin = Math.min(dragSelect.value.startMin, dragSelect.value.endMin);
            const botMin = Math.max(dragSelect.value.startMin, dragSelect.value.endMin);
            const top = ((topMin / 60) - (props.hourStart || 0)) * 50;
            const height = ((botMin - topMin) / 60) * 50;
            return { top: top + 'px', height: height + 'px' };
        };

        return { dragSelect, onColMousedown, onColMousemove, onColMouseup, getDragSelectStyle };
    },
    methods: {
        // Absolute weekday name for a date (independent of first-day-of-week rotation).
        dayName(date) {
            return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
        },
        formatTimeLabel(hours) {
            const date = new Date();
            date.setHours(hours, 0, 0, 0);
            return this.formatTime(date.getTime());
        },
        getCreatingEventStyle(evt) {
            const start = new Date(evt.start);
            const end = new Date(evt.end);
            const startMinutes = start.getHours() * 60 + start.getMinutes();
            const endMinutes = end.getHours() * 60 + end.getMinutes();
            // Ensure ghost has at least minimal height
            const diffMinutes = Math.max(endMinutes - startMinutes, 30);

            // Offset by the first visible hour (startHour) so the ghost lands right.
            const top = (startMinutes / 60 - (this.hourStart || 0)) * 50;
            const height = (diffMinutes / 60) * 50;
            return { top: top + 'px', height: height + 'px' };
        }
    }
};

// ----------------------------------------------------------------
// Main NativeCalendar Component
// ----------------------------------------------------------------

var NativeCalendar = {
    components: {
        'calendar-toolbar': CalendarToolbar,
        'month-view': MonthView,
        'time-grid-view': TimeGridView,
        'year-view': {
            template: /* html */ `
                <div class="h-full overflow-auto bg-1 p-4">
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div v-for="month in months" :key="month.key"
                             class="rounded-xl border border-color-default bg-2 shadow-sm hover:shadow-md transition-all cursor-pointer p-3"
                             @click="$emit('jump-to-month', month.date)">
                            <div class="flex items-center justify-between mb-2">
                                <div>
                                    <p class="text-[11px] uppercase tracking-wide text-color-1">{{ month.year }}</p>
                                    <p class="text-lg font-bold text-color-2">{{ month.label }}</p>
                                </div>
                                <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                                      :class="month.isCurrent ? 'bg-blue-600 text-white' : 'bg-1 text-color-1 border border-color-default'">
                                    {{ month.count }} events
                                </span>
                            </div>
                            <div class="grid grid-cols-7 gap-1 text-[10px] text-color-1 mb-2">
                                <span v-for="day in month.weekLabels" :key="day" class="text-center uppercase tracking-wide">{{ day }}</span>
                            </div>
                            <div class="grid grid-cols-7 gap-1 text-[10px] leading-4">
                                <span v-for="day in month.previewDays" :key="day.key"
                                      class="relative rounded text-center py-0.5"
                                      :class="day.isToday ? 'bg-blue-600 text-white font-bold' : (day.isCurrentMonth ? 'text-color-2' : 'text-transparent')">
                                    {{ day.label }}
                                    <span v-if="day.hasEvent && !day.isToday" class="absolute left-1/2 -translate-x-1/2 bottom-0 w-1 h-1 rounded-full bg-blue-500"></span>
                                </span>
                            </div>
                            <div class="flex gap-1 mt-3">
                                <span v-for="(color, idx) in month.topColors" :key="idx" class="w-2.5 h-2.5 rounded-full" :style="{ backgroundColor: color }"></span>
                                <span v-if="!month.topColors.length" class="text-xs text-color-1">No events yet</span>
                            </div>
                        </div>
                    </div>
                </div>
            `,
            props: ['months'],
            emits: ['jump-to-month']
        },
        'agenda-view': {
            template: /* html */ `
                <div class="h-full overflow-auto bg-1 p-4 space-y-3">
                    <div v-if="!agenda.length" class="rounded-xl border border-color-default bg-2 p-6 text-center text-color-1">
                        No upcoming events in this window.
                    </div>
                    <div v-for="section in agenda" :key="section.key" class="rounded-xl border border-color-default bg-2 shadow-sm overflow-hidden">
                        <div class="px-4 py-3 flex items-center justify-between border-b border-color-default">
                            <div>
                                <p class="text-[11px] uppercase tracking-wide text-color-1">{{ section.weekday }}</p>
                                <p class="text-lg font-bold text-color-2">{{ section.label }}</p>
                            </div>
                            <span class="text-[11px] px-3 py-1 rounded-full bg-1 text-color-1 border border-color-default">{{ section.events.length }} items</span>
                        </div>
                        <div class="divide-y divide-color-default">
                            <!-- G7: agenda rows are clickable -->
                            <div v-for="evt in section.events" :key="evt.id"
                                 class="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-color-hover transition-colors"
                                 @click="$emit('select-event', evt, $event)">
                                <span class="w-2 h-2 rounded-full flex-shrink-0" :style="{ backgroundColor: evt.color }"></span>
                                <div class="flex-1 min-w-0">
                                    <p class="text-sm font-semibold text-color-2 truncate">{{ evt.title }}</p>
                                    <p class="text-xs text-color-1">{{ evt.timeLabel }}</p>
                                </div>
                                <span v-if="evt.isAllDay" class="text-[11px] px-2 py-1 rounded-full bg-1 border border-color-default text-color-1 flex-shrink-0">All day</span>
                            </div>
                        </div>
                    </div>
                </div>
            `,
            props: ['agenda'],
            emits: ['select-event']
        },
        'custom-view': {
            template: /* html */ `
                <div class="h-full overflow-auto bg-1">
                    <!-- Weeks unit: stacked week rows -->
                    <template v-if="unitIsWeeks">
                        <div class="grid grid-cols-7 border-b border-color-default bg-2 sticky top-0 z-10">
                            <div v-for="day in weekDays" :key="day" class="py-2 text-center text-xs font-semibold text-color-1 uppercase tracking-wide">{{ day }}</div>
                        </div>
                        <div class="grid grid-cols-7">
                            <div v-for="(cell, idx) in weeks" :key="idx"
                                 class="min-h-[90px] border-b border-r border-color-default p-1 flex flex-col gap-0.5 cursor-pointer hover:bg-2"
                                 :data-date="cell.date.toISOString()"
                                 :class="{'bg-blue-50 dark:bg-blue-900/30': isToday(cell.date)}"
                                 @click="$emit('create-event', cell.date, $event)">
                                <!-- G16: month-start marking -->
                                <span class="text-[11px] font-medium ml-auto whitespace-nowrap" :class="isToday(cell.date) ? 'bg-blue-600 text-white rounded-full w-5 h-5 flex items-center justify-center' : 'text-color-1'">
                                    <span v-if="cell.dayNumber === 1 && !isToday(cell.date)" class="font-semibold text-[9px]">{{ cell.monthLabel }}</span>
                                    <template v-else>{{ cell.dayNumber }}</template>
                                </span>
                                <!-- G3 + G13: multi-day events with time prefix -->
                                <div v-for="event in getMultiDayEventsForDate(cell.date)" :key="event.id"
                                     class="px-1 py-0.5 text-[10px] rounded truncate text-white"
                                     :class="event.isContinuation ? 'rounded-l-none opacity-90' : ''"
                                     :style="getEventStyle(event)"
                                     @mousedown.stop="$emit('start-drag', event, $event, 'month-move')"
                                     @click.stop="$emit('select-event', event, $event)">
                                    <span v-if="event.isRecurringInstance">↻ </span>
                                    <span v-if="event.isContinuation" class="opacity-60 mr-0.5">◂</span>
                                    <span v-if="!event.isContinuation && chipTimePrefix(event)" class="opacity-80 mr-0.5">{{ chipTimePrefix(event) }}</span>
                                    {{ event.title }}
                                </div>
                            </div>
                        </div>
                    </template>
                    <!-- Months unit: one mini-grid per month -->
                    <template v-else>
                        <div v-for="month in months" :key="month.key" class="border-b border-color-default">
                            <div class="px-3 py-2 bg-2 sticky top-0 z-10 text-sm font-bold text-color-2">{{ month.label }}</div>
                            <div class="grid grid-cols-7 bg-2 border-b border-color-default">
                                <div v-for="day in weekDays" :key="day" class="py-1 text-center text-[10px] font-semibold text-color-1 uppercase">{{ day }}</div>
                            </div>
                            <div class="grid grid-cols-7">
                                <div v-for="(cell, idx) in month.cells" :key="idx"
                                     class="min-h-[70px] border-b border-r border-color-default p-1 flex flex-col gap-0.5 cursor-pointer hover:bg-2"
                                     :data-date="cell.date.toISOString()"
                                     :class="{'opacity-40': !cell.isCurrentMonth, 'bg-blue-50 dark:bg-blue-900/30': isToday(cell.date)}"
                                     @click="cell.isCurrentMonth && $emit('create-event', cell.date, $event)">
                                    <!-- G16: month-start marking -->
                                    <span class="text-[11px] font-medium ml-auto whitespace-nowrap" :class="isToday(cell.date) ? 'bg-blue-600 text-white rounded-full w-5 h-5 flex items-center justify-center' : 'text-color-1'">
                                        <span v-if="cell.dayNumber === 1 && !isToday(cell.date)" class="font-semibold text-[9px]">{{ cell.monthLabel }}</span>
                                        <template v-else>{{ cell.dayNumber }}</template>
                                    </span>
                                    <!-- G3 + G13: multi-day events with time prefix -->
                                    <div v-for="event in getMultiDayEventsForDate(cell.date)" :key="event.id"
                                         class="px-1 py-0.5 text-[10px] rounded truncate text-white"
                                         :class="event.isContinuation ? 'rounded-l-none opacity-90' : ''"
                                         :style="getEventStyle(event)"
                                         @mousedown.stop="$emit('start-drag', event, $event, 'month-move')"
                                         @click.stop="$emit('select-event', event, $event)">
                                        <span v-if="event.isRecurringInstance">↻ </span>
                                        <span v-if="event.isContinuation" class="opacity-60 mr-0.5">◂</span>
                                        <span v-if="!event.isContinuation && chipTimePrefix(event)" class="opacity-80 mr-0.5">{{ chipTimePrefix(event) }}</span>
                                        {{ event.title }}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </template>
                </div>
            `,
            props: ['unitIsWeeks', 'months', 'weeks', 'weekDays', 'getMultiDayEventsForDate', 'getEventsForDate', 'getEventStyle', 'isToday', 'timeFormat'],
            emits: ['create-event', 'start-drag', 'select-event'],
            setup(props) {
                const df = window.dateFns;
                // G13: time prefix for custom-view chips (same as MonthView)
                const chipTimePrefix = (event) => {
                    if (!event || event.isAllDay) return '';
                    const d = new Date(event.start);
                    if (isNaN(d.getTime())) return '';
                    return props.timeFormat === '24' ? df.format(d, 'HH:mm') : df.format(d, 'h:mm a');
                };
                return { chipTimePrefix };
            }
        }
    },
    template: /* html */ `
        <div class="flex flex-col h-full w-full bg-1">
            <calendar-toolbar
                :current-title="currentTitle"
                :current-view="currentView"
                :views="views"
                :custom-label="customLabel"
                @prev="prev"
                @next="next"
                @today="today"
                @change-view="changeView">
            </calendar-toolbar>

            <div class="flex-1 overflow-hidden relative">
                <month-view v-if="currentView === 'Month'"
                    :cells="monthCells"
                    :week-days="weekDays"
                    :drag-state="dragState"
                    :get-events-for-date="getEventsForDate"
                    :get-multi-day-events-for-date="getMultiDayEventsForDate"
                    :get-event-style="getEventStyle"
                    :is-today="isToday"
                    :creating-event="creatingEvent"
                    :time-format="timeFormat"
                    :read-only="readOnly"
                    @create-event="createMonthEvent"
                    @start-drag="startDrag"
                    @select-event="selectEvent"
                    @drag-select-create="handleDragSelectCreate">
                </month-view>

                <time-grid-view v-if="currentView === 'Week' || currentView === 'Day'"
                    :current-view="currentView"
                    :visible-dates="visibleDates"
                    :week-days="weekDays"
                    :is-today="isToday"
                    :current-time-top="currentTimeTop"
                    :drag-state="dragState"
                    :selected-event-id="selectedEventId"
                    :event-cursor="eventCursor"
                    :get-events-with-layout="getEventsWithLayout"
                    :get-timed-events-with-layout="getTimedEventsWithLayout"
                    :get-all-day-events-for-date="getAllDayEventsForDate"
                    :all-day-events="allDayEventsForView"
                    :get-event-style="getEventStyle"
                    :get-week-event-position="getWeekEventPosition"
                    :get-ghost-style="getGhostStyle"
                    :format-time="formatTime"
                    :is-same-day="isSameDay"
                    :time-format="timeFormat"
                    :creating-event="creatingEvent"
                    :hour-start="hourStart"
                    :hour-count="hourCount"
                    :read-only="readOnly"
                    @create-time-event="createTimeEvent"
                    @start-drag="startDrag"
                    @select-event="selectEvent"
                    @drag-select-create="handleDragSelectCreate">
                </time-grid-view>

                <year-view v-if="currentView === 'Year'"
                    :months="yearMonths"
                    @jump-to-month="goToMonth">
                </year-view>

                <custom-view v-if="currentView === 'Custom'"
                    :unit-is-weeks="customUnitIsWeeks"
                    :months="customMonths"
                    :weeks="customWeeks"
                    :week-days="weekDays"
                    :get-events-for-date="getEventsForDate"
                    :get-multi-day-events-for-date="getMultiDayEventsForDate"
                    :get-event-style="getEventStyle"
                    :is-today="isToday"
                    :time-format="timeFormat"
                    @create-event="createMonthEvent"
                    @start-drag="startDrag"
                    @select-event="selectEvent">
                </custom-view>

                <agenda-view v-if="currentView === 'Agenda'"
                    :agenda="agendaSections"
                    @select-event="selectEvent">
                </agenda-view>
                
                <!-- Drag Ghost -->
                <div v-if="dragState.isDragging && dragState.action === 'month-move' && dragState.ghostEvent" 
                     class="drag-ghost px-2 py-1 text-xs rounded text-white font-bold truncate w-32 pointer-events-none"
                     :style="[getEventStyle(dragState.ghostEvent), { left: dragState.mouseX + 'px', top: dragState.mouseY + 'px' }]">
                    {{ dragState.ghostEvent.title }}
                </div>
            </div>
        </div>
    `,
    props: {
        events: { type: Array, default: () => [] },
        timeFormat: { type: String, default: '12' },
        dateFormat: { type: String, default: 'MMM d' }, // date-fns pattern for date display
        creatingEvent: { type: Object, default: null },
        // P1 settings parity: these used to be saved but never reached the renderer.
        firstDayOfWeek: { default: 0 },            // 0 = Sunday, 1 = Monday (string or number)
        startHour: { type: String, default: '00:00' }, // e.g. '05:00'; first hour shown in time grid
        extended: { type: Boolean, default: false },    // show full 24h regardless of startHour
        readOnly: { type: Boolean, default: false },    // disable create/edit/drag/resize
        colors: { type: Array, default: () => ["#3f51b5", "#e3165b", "#ff6652", "#4caf50", "#ff9800", "#03a9f4", "#9e9e9e", "#27282f"] },
        // G6: colorFilters[i] = true means type (i+1) is hidden in all views.
        colorFilters: { type: Array, default: () => [] },
        initialView: { type: String, default: 'Month' },
        selectedDate: { default: null },           // initial date (Date | ISO string | null)
        customDuration: { default: 3 },            // N for the custom-duration view
        customUnit: { type: String, default: 'Months' } // 'Weeks' | 'Months'
    },
    emits: ['update:events', 'event-click', 'event-create', 'view-change', 'occurrence-drag'],
    /**
     * @param {NativeCalendarProps} props
     * @param {Object} context
     * @param {(event: string, ...args: any[]) => void} context.emit
     */
    setup(props, { emit }) {
        const { ref, computed, onMounted, onUnmounted, watch } = Vue;

        const ALL_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

        // Event start/end are ISO strings from the data layer (recurring instances
        // are already ms). Coerce to epoch ms before any arithmetic — naive
        // string subtraction yields NaN, which silently broke agenda sorting and
        // week-view stacking on real data.
        const ms = (v) => typeof v === 'number' ? v : new Date(v).getTime();

        // First day of week (Sunday=0 / Monday=1), honored everywhere we touch weeks.
        const weekStartsOn = computed(() => {
            const n = parseInt(props.firstDayOfWeek, 10);
            return (n === 1) ? 1 : 0;
        });
        // date-fns week helpers, pre-bound to the configured first day.
        const startOfWeekCfg = (date) => df.startOfWeek(date, { weekStartsOn: weekStartsOn.value });
        const endOfWeekCfg = (date) => df.endOfWeek(date, { weekStartsOn: weekStartsOn.value });
        // Weekday header labels, rotated so the configured first day comes first.
        const weekDays = computed(() => {
            const s = weekStartsOn.value;
            return Array.from({ length: 7 }, (_, i) => ALL_WEEKDAYS[(i + s) % 7]);
        });
        // Single-letter labels (year mini-months), same rotation.
        const weekLabelsShort = computed(() => weekDays.value.map(d => d[0]));

        // First hour shown in the vertical time grid (Day/Week). 0 when extended.
        const hourStart = computed(() => {
            if (props.extended) return 0;
            const m = String(props.startHour || '00:00').match(/^(\d{1,2})/);
            const h = m ? parseInt(m[1], 10) : 0;
            return (h >= 0 && h <= 23) ? h : 0;
        });
        const hourCount = computed(() => 24 - hourStart.value);

        const views = ['Day', 'Week', 'Month', 'Custom', 'Year', 'Agenda'];
        const currentView = ref(views.includes(props.initialView) ? props.initialView : 'Month');
        // Label for the custom-duration view button, e.g. "3 Months" / "12 Weeks".
        const customLabel = computed(() => `${parseInt(props.customDuration, 10) || 3} ${props.customUnit || 'Months'}`);
        const currentDate = ref(props.selectedDate ? new Date(props.selectedDate) : new Date());
        const selectedEventId = ref(null);

        // Event colors come from the calendar's configured palette (custom or default).
        const colors = computed(() => (Array.isArray(props.colors) && props.colors.length) ? props.colors : ["#3f51b5", "#e3165b", "#ff6652", "#4caf50", "#ff9800", "#03a9f4", "#9e9e9e", "#27282f"]);

        // Drag State
        const dragState = ref({
            eventId: null,
            isDragging: false,
            wasDragging: false,
            startY: 0,
            originalStart: 0,
            originalEnd: 0,
            action: 'move',
            ghostEvent: null,
            mouseX: 0,
            mouseY: 0
        });

        const eventCursor = computed(() => {
            if (dragState.value.isDragging && dragState.value.eventId) {
                return dragState.value.action === 'resize' ? 'ns-resize' : 'grabbing';
            }
            return 'pointer';
        });

        // Date Logic
        const currentTitle = computed(() => {
            if (currentView.value === 'Day') return df.format(currentDate.value, 'MMMM d, yyyy');
            if (currentView.value === 'Week') {
                const start = startOfWeekCfg(currentDate.value);
                const end = endOfWeekCfg(currentDate.value);
                return df.format(start, 'MMM d') + ' - ' + df.format(end, 'MMM d');
            }
            if (currentView.value === 'Agenda') {
                const start = df.startOfDay(currentDate.value);
                const end = df.addDays(start, 13);
                return 'Agenda: ' + df.format(start, 'MMM d') + ' - ' + df.format(end, 'MMM d');
            }
            if (currentView.value === 'Year') return df.format(currentDate.value, 'yyyy');
            if (currentView.value === 'Custom') {
                const r = customRange.value;
                return df.format(r.start, 'MMM d') + ' - ' + df.format(r.end, 'MMM d, yyyy');
            }
            return df.format(currentDate.value, 'MMMM yyyy');
        });

        const isToday = (date) => df.isSameDay(date, new Date());
        const isSameDay = (d1, d2) => df.isSameDay(d1, d2);

        // Navigation
        // Switching views preserves the day you were looking at; each view's
        // computeds normalize the anchor themselves (startOfWeek/startOfYear).
        // Mutating currentDate here used to clobber the date (e.g. Year set it
        // to Jan 1, so a following switch to Agenda showed the wrong window).
        const changeView = (view) => {
            currentView.value = view;
        };
        const prev = () => {
            if (currentView.value === 'Month') currentDate.value = df.subMonths(currentDate.value, 1);
            else if (currentView.value === 'Week') currentDate.value = df.subWeeks(currentDate.value, 1);
            else if (currentView.value === 'Year') currentDate.value = df.subYears(currentDate.value, 1);
            else if (currentView.value === 'Agenda') currentDate.value = df.subWeeks(currentDate.value, 2);
            else if (currentView.value === 'Custom') currentDate.value = customUnitIsWeeks.value ? df.subWeeks(currentDate.value, customN.value) : df.subMonths(currentDate.value, customN.value);
            else currentDate.value = df.subDays(currentDate.value, 1);
        };
        const next = () => {
            if (currentView.value === 'Month') currentDate.value = df.addMonths(currentDate.value, 1);
            else if (currentView.value === 'Week') currentDate.value = df.addWeeks(currentDate.value, 1);
            else if (currentView.value === 'Year') currentDate.value = df.addYears(currentDate.value, 1);
            else if (currentView.value === 'Agenda') currentDate.value = df.addWeeks(currentDate.value, 2);
            else if (currentView.value === 'Custom') currentDate.value = customUnitIsWeeks.value ? df.addWeeks(currentDate.value, customN.value) : df.addMonths(currentDate.value, customN.value);
            else currentDate.value = df.addDays(currentDate.value, 1);
        };
        const today = () => currentDate.value = new Date();
        const goToMonth = (date) => {
            currentDate.value = df.startOfMonth(date);
            currentView.value = 'Month';
        };

        // ---- Custom-duration view (e.g. "3 Months" / "12 Weeks") ----
        const customN = computed(() => Math.max(1, parseInt(props.customDuration, 10) || 3));
        const customUnitIsWeeks = computed(() => (props.customUnit || 'Months') === 'Weeks');
        // Date span the custom view covers, anchored at the current month/week start.
        const customRange = computed(() => {
            if (customUnitIsWeeks.value) {
                const start = startOfWeekCfg(currentDate.value);
                return { start, end: df.addDays(start, customN.value * 7 - 1) };
            }
            const start = df.startOfMonth(currentDate.value);
            return { start, end: df.endOfMonth(df.addMonths(start, customN.value - 1)) };
        });
        // Months unit: N consecutive month grids (reuses the month-cell shape).
        const customMonths = computed(() => {
            const base = df.startOfMonth(currentDate.value);
            return Array.from({ length: customN.value }, (_, m) => {
                const monthStart = df.addMonths(base, m);
                const gridStart = startOfWeekCfg(monthStart);
                const cells = Array.from({ length: 42 }, (_, i) => {
                    const date = df.addDays(gridStart, i);
                    const dayNumber = df.getDate(date);
                    // G16: monthLabel on 1st of each month
                    return { date, dayNumber, isCurrentMonth: df.isSameMonth(date, monthStart), monthLabel: dayNumber === 1 ? df.format(date, 'MMM 1') : null };
                });
                // Drop a trailing all-padding week (keeps short months from showing a blank row).
                const trimmed = cells.slice(0, df.isSameMonth(cells[35].date, monthStart) ? 42 : 35);
                return { key: df.format(monthStart, 'yyyy-MM'), label: df.format(monthStart, 'MMMM yyyy'), cells: trimmed };
            });
        });
        // Weeks unit: one continuous grid of N weeks.
        const customWeeks = computed(() => {
            const start = startOfWeekCfg(currentDate.value);
            return Array.from({ length: customN.value * 7 }, (_, i) => {
                const date = df.addDays(start, i);
                const dayNumber = df.getDate(date);
                // G16: monthLabel on 1st of each month
                return { date, dayNumber, isCurrentMonth: true, monthLabel: dayNumber === 1 ? df.format(date, 'MMM 1') : null };
            });
        });

        // Grid Logic — 42-cell month grid aligned to the configured first day of week.
        // G16: cells on the 1st of a month include a monthLabel ("Jul 1") for display.
        const monthCells = computed(() => {
            const monthStart = df.startOfMonth(currentDate.value);
            const gridStart = startOfWeekCfg(monthStart);
            return Array.from({ length: 42 }, (_, i) => {
                const date = df.addDays(gridStart, i);
                const dayNumber = df.getDate(date);
                return {
                    date,
                    dayNumber,
                    isCurrentMonth: df.isSameMonth(date, monthStart),
                    monthLabel: dayNumber === 1 ? df.format(date, 'MMM 1') : null
                };
            });
        });

        const visibleDates = computed(() => {
            if (currentView.value === 'Day') return [currentDate.value];
            if (currentView.value === 'Week') {
                const start = startOfWeekCfg(currentDate.value);
                return Array.from({ length: 7 }, (_, i) => df.addDays(start, i));
            }
            if (currentView.value === 'Agenda') {
                // Agenda shows upcoming events from the day you're looking at.
                const start = df.startOfDay(currentDate.value);
                return Array.from({ length: 14 }, (_, i) => df.addDays(start, i));
            }
            return [];
        });

        // G1: Parse Syncfusion recurrenceException stamps into local calendar days.
        // Format: comma-separated UTC stamps like "20260702T220000Z".
        // Returns a Set of "yyyy-MM-dd" strings (local time) for day-level matching.
        const parseExceptionDays = (exceptionStr) => {
            if (!exceptionStr) return new Set();
            return new Set(
                exceptionStr.split(',').map(s => s.trim()).filter(Boolean).map(stamp => {
                    // Parse "20260702T220000Z" as UTC, convert to local date string.
                    const m = stamp.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
                    if (!m) return null;
                    const d = new Date(Date.UTC(+m[1], +m[2]-1, +m[3], +m[4], +m[5], +m[6]));
                    return df.format(d, 'yyyy-MM-dd');
                }).filter(Boolean)
            );
        };

        // Recurrence Expansion Logic
        const processedEvents = computed(() => {
            const results = [];

            // G6: build a set of filtered-out types (1-indexed)
            const filteredTypes = new Set(
                (props.colorFilters || []).map((on, i) => on ? (i + 1) : null).filter(t => t !== null)
            );

            // 1. Determine range (generous padding to avoid edge cases)
            let rangeStart, rangeEnd;
            if (currentView.value === 'Month') {
                 const start = df.startOfMonth(currentDate.value);
                 rangeStart = df.subWeeks(start, 1);
                 rangeEnd = df.addWeeks(df.endOfMonth(currentDate.value), 1);
            } else if (currentView.value === 'Year') {
                 const start = df.startOfYear(currentDate.value);
                 rangeStart = df.subMonths(start, 1);
                 rangeEnd = df.addMonths(df.endOfYear(currentDate.value), 1);
            } else if (currentView.value === 'Custom') {
                 const r = customRange.value;
                 rangeStart = df.subWeeks(r.start, 1);
                 rangeEnd = df.addWeeks(r.end, 1);
            } else {
                const visible = visibleDates.value;
                if (visible.length) {
                    rangeStart = df.subDays(visible[0], 1);
                    rangeEnd = df.addDays(visible[visible.length - 1], 1);
                } else {
                    rangeStart = df.subMonths(currentDate.value, 1);
                    rangeEnd = df.addMonths(currentDate.value, 1);
                }
            }

            (props.events || []).forEach(event => {
                // G6: skip filtered types
                if (filteredTypes.size > 0 && filteredTypes.has(event.type || 1)) return;

                if (!event.recurrencerule) {
                    results.push(event);
                    return;
                }

                if (window.rrule) {
                    try {
                        const RRule = window.rrule.RRule || window.RRule;
                        const rrulestr = window.rrule.rrulestr || window.rrulestr;

                        if (!RRule || !rrulestr) {
                            console.error('[NativeCalendar] RRule library not found correctly', { RRule: !!RRule, rrulestr: !!rrulestr });
                            results.push(event);
                            return;
                        }

                        // "FREQ=WEEKLY;UNTIL=..."
                        let ruleString = event.recurrencerule;
                        ruleString = ruleString.split(';').filter(part => part.trim() !== '').join(';');
                        ruleString = ruleString.startsWith("RRULE:")
                            ? ruleString
                            : "RRULE:" + ruleString;

                        const options = rrulestr(ruleString).options;
                        // rrulestr() without DTSTART defaults dtstart to "now" and
                        // derives byhour/byminute/bysecond from it. Overriding only
                        // dtstart leaves those stale, which can drop the FIRST
                        // occurrence (candidate time-of-day < dtstart) and place
                        // occurrences at parse-time-of-day. Anchor everything to the
                        // event's local calendar day at 00:00 floating-UTC; the
                        // instance rebuild below restores the real wall-clock time.
                        const anchor = new Date(event.start);
                        options.dtstart = new Date(Date.UTC(
                            anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 0, 0, 0
                        ));
                        options.byhour = [0];
                        options.byminute = [0];
                        options.bysecond = [0];

                        const rule = new RRule(options);
                        // Widen by a day on both ends: occurrences sit at 00:00
                        // floating-UTC while rangeStart/rangeEnd are local times.
                        const dates = rule.between(df.subDays(rangeStart, 1), df.addDays(rangeEnd, 1), true);

                        // G1: Parse exception days for day-level matching (DST-tolerant).
                        const exceptionDays = parseExceptionDays(event.recurrenceException);

                        // start/end are ISO strings (or ms) — normalize to ms.
                        const origStartMs = new Date(event.start).getTime();
                        const origEndMs = new Date(event.end).getTime();
                        const duration = (isNaN(origEndMs) || isNaN(origStartMs)) ? 3600000 : (origEndMs - origStartMs);
                        const origStart = new Date(origStartMs);

                        dates.forEach(date => {
                             // rrule.between() returns occurrences whose Y/M/D is correct
                             // but whose time-of-day is in UTC (rrule's floating-time
                             // convention). Rebuild each instance on the occurrence's
                             // calendar day using the ORIGINAL event's local wall-clock
                             // time, so a 10:00 event stays at 10:00 every day.
                             const instance = new Date(
                                 date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(),
                                 origStart.getHours(), origStart.getMinutes(), origStart.getSeconds()
                             );
                             const startMs = instance.getTime();

                             // G1: skip occurrences that fall on an exception day (local calendar day).
                             if (exceptionDays.size > 0) {
                                 const dayKey = df.format(instance, 'yyyy-MM-dd');
                                 if (exceptionDays.has(dayKey)) return;
                             }

                             const endMs = startMs + duration;
                             results.push({
                                 ...event,
                                 start: startMs,
                                 end: endMs,
                                 id: event.id + '_' + startMs,
                                 originalEventId: event.id,
                                 occurrenceStart: startMs,  // G1/G10: original occurrence start for edits
                                 isRecurringInstance: true
                             });
                        });
                    } catch (e) {
                        console.warn("[NativeCalendar] Recurrence error for event", event.title, e);
                        results.push(event);
                    }
                } else {
                    results.push(event);
                }
            });

            return results;
        });

        // Event Logic

        // G3: Multi-day events appear in every day they cover (not just start day).
        // An event ending exactly at midnight (00:00) does NOT cover that final day.
        // Returns events that should appear in 'date', with isContinuation=true for days after start.
        const getMultiDayEventsForDate = (date) => {
            const dayStart = df.startOfDay(date).getTime();
            const dayEnd = df.endOfDay(date).getTime();
            return processedEvents.value.filter(e => {
                const eStart = ms(e.start);
                const eEnd = ms(e.end);
                // Event overlaps with this day (end at exact midnight doesn't count)
                return eStart < dayEnd && eEnd > dayStart && !(eEnd === dayStart);
            }).map(e => {
                const isContinuation = !df.isSameDay(new Date(ms(e.start)), date);
                return { ...e, isContinuation };
            }).sort((a, b) => (ms(a.start) - ms(b.start)) || (ms(b.end) - ms(a.end)));
        };

        // Events that START on this date (used for layouts that don't want multi-day spans).
        const getEventsForDate = (date) => {
            return processedEvents.value.filter(e => df.isSameDay(new Date(ms(e.start)), date));
        };

        // G2: All-day events for a given date in the time-grid all-day strip.
        const getAllDayEventsForDate = (date) => {
            const dayStart = df.startOfDay(date).getTime();
            const dayEnd = df.endOfDay(date).getTime();
            return processedEvents.value.filter(e => {
                if (!e.isAllDay) return false;
                const eStart = ms(e.start);
                const eEnd = ms(e.end);
                return eStart < dayEnd && eEnd > dayStart;
            });
        };

        // G2: Timed events for the time-grid (excludes all-day events).
        const getTimedEventsForDate = (date) => {
            return processedEvents.value.filter(e => !e.isAllDay && df.isSameDay(new Date(ms(e.start)), date));
        };

        // G2: Whether any all-day events exist for the current visible dates.
        const allDayEventsForView = computed(() => {
            return visibleDates.value.some(d => getAllDayEventsForDate(d).length > 0);
        });

        const getEventsWithLayout = (date) => {
            const dayEvents = getTimedEventsForDate(date).map(e => ({...e}));
            if (dayEvents.length === 0) return [];
            dayEvents.sort((a, b) => (ms(a.start) - ms(b.start)) || (ms(b.end) - ms(a.end)));
            const columns = [];
            dayEvents.forEach(ev => {
                let placed = false;
                for (let i = 0; i < columns.length; i++) {
                    const col = columns[i];
                    const hasOverlap = col.some(existing => Math.max(ms(existing.start), ms(ev.start)) < Math.min(ms(existing.end), ms(ev.end)));
                    if (!hasOverlap) {
                        col.push(ev);
                        ev.colIndex = i;
                        placed = true;
                        break;
                    }
                }
                if (!placed) {
                    columns.push([ev]);
                    ev.colIndex = columns.length - 1;
                }
            });
            dayEvents.forEach(ev => {
                const widthPercent = 100 / columns.length;
                ev.style = { left: (ev.colIndex * widthPercent) + '%', width: (widthPercent * 0.8) + '%' };
            });
            return dayEvents;
        };

        // G2: alias so the time-grid template can request timed-only layout explicitly.
        const getTimedEventsWithLayout = getEventsWithLayout;

        const formatTime = (timestamp) => {
            const d = new Date(timestamp);
            if (isNaN(d.getTime())) return '';
            if (props.timeFormat === '12') return df.format(d, 'h:mm a');
            return df.format(d, 'HH:mm');
        };

        const yearMonths = computed(() => {
            const startOfYear = df.startOfYear(currentDate.value);
            const today = new Date();
            return Array.from({ length: 12 }, (_, i) => {
                const monthDate = df.addMonths(startOfYear, i);
                const start = df.startOfMonth(monthDate);
                const monthEvents = processedEvents.value.filter(ev => df.isSameMonth(new Date(ev.start), monthDate));
                // Days that have at least one event (for the dot under the number).
                const eventDays = new Set(monthEvents.map(ev => df.format(new Date(ev.start), 'yyyy-MM-dd')));
                // Full month grid: leading blanks to align the 1st under its weekday,
                // then every day of the month.
                const gridStart = startOfWeekCfg(start);
                const gridEnd = endOfWeekCfg(df.endOfMonth(monthDate));
                const previewDays = df.eachDayOfInterval({ start: gridStart, end: gridEnd }).map(dayDate => {
                    const key = df.format(dayDate, 'yyyy-MM-dd');
                    const inMonth = df.isSameMonth(dayDate, monthDate);
                    return {
                        key,
                        label: inMonth ? df.getDate(dayDate) : '',
                        isCurrentMonth: inMonth,
                        isToday: df.isSameDay(dayDate, today),
                        hasEvent: inMonth && eventDays.has(key)
                    };
                });
                const topColors = monthEvents.slice(0, 4).map(ev => colors.value[((ev.type || 1) - 1) % colors.value.length]);
                return {
                    key: df.format(monthDate, 'yyyy-MM'),
                    date: start,
                    label: df.format(monthDate, 'MMMM'),
                    year: df.format(monthDate, 'yyyy'),
                    previewDays,
                    topColors,
                    weekLabels: weekLabelsShort.value,
                    count: monthEvents.length,
                    isCurrent: df.isSameMonth(monthDate, today)
                };
            });
        });

        const agendaSections = computed(() => {
            const dates = visibleDates.value;
            const start = dates.length ? dates[0] : df.startOfDay(currentDate.value);
            const end = dates.length ? dates[dates.length - 1] : df.addDays(start, 13);
            const items = processedEvents.value
                .filter(ev => df.isWithinInterval(new Date(ev.start), { start: df.startOfDay(start), end: df.endOfDay(end) }))
                .sort((a, b) => ms(a.start) - ms(b.start))
                .map(ev => ({
                    ...ev,
                    color: colors.value[((ev.type || 1) - 1) % colors.value.length],
                    timeLabel: ev.isAllDay ? 'All day' : `${formatTime(ev.start)} - ${formatTime(ev.end)}`,
                    dateObj: new Date(ev.start)
                }));

            const grouped = [];
            items.forEach(ev => {
                const key = df.format(ev.dateObj, 'yyyy-MM-dd');
                let bucket = grouped.find(g => g.key === key);
                if (!bucket) {
                    bucket = {
                        key,
                        label: df.format(ev.dateObj, 'MMMM d'),
                        weekday: df.format(ev.dateObj, 'EEEE'),
                        events: []
                    };
                    grouped.push(bucket);
                }
                bucket.events.push(ev);
            });

            return grouped;
        });

        const getEventStyle = (event, isWeekView = false) => {
            const color = colors.value[((event.type || 1) - 1) % colors.value.length];
            if (isWeekView) return { borderLeftColor: color, backgroundColor: color + '20', color: color, ...event.style };
            return { backgroundColor: color, color: 'white' };
        };

        // Pixels from the top of the grid for a given Date, accounting for the
        // first visible hour (startHour). 50px per hour.
        const topFor = (date) => ((date.getHours() * 60 + date.getMinutes()) / 60 - hourStart.value) * 50;

        const getWeekEventPosition = (event) => {
            const start = new Date(event.start);
            const end = new Date(event.end);
            const top = topFor(start);
            const height = Math.max(((end - start) / 3600000) * 50, 20);
            return { top: top + 'px', height: height + 'px' };
        };

        const getGhostStyle = () => {
            const start = new Date(dragState.value.originalStart);
            const end = new Date(dragState.value.originalEnd);
            const top = topFor(start);
            const height = Math.max(((end - start) / 3600000) * 50, 20);
            return { top: top + 'px', height: height + 'px', width: '80%', left: '0%' };
        };

        // Interaction Emitters
        const createMonthEvent = (date, evt) => {
            if (props.readOnly) return;
            const start = df.startOfDay(date);
            const end = df.endOfDay(date);
            emit('event-create', { start: start.getTime(), end: end.getTime(), isAllDay: true, event: evt });
        };

        const createTimeEvent = (date, event) => {
            if (props.readOnly) return;
            if (dragState.value.isDragging || dragState.value.wasDragging) return;
            if (event.target.closest('.event-card')) return;

            const rect = event.currentTarget.getBoundingClientRect();
            const y = event.clientY - rect.top;
            // Offset by the first visible hour so clicks map to the right time.
            const hours = Math.floor(y / 50) + hourStart.value;
            const start = df.set(date, { hours: hours, minutes: 0 });
            const end = df.addMinutes(start, 60);
            emit('event-create', { start: start.getTime(), end: end.getTime(), isAllDay: false, event: event });
        };

        const selectEvent = (event, e) => {
            if (dragState.value.isDragging || dragState.value.wasDragging) return;
            
            // Recurring instances are emitted AS the instance (occurrence dates +
            // isRecurringInstance/originalEventId/occurrenceStart) so the app layer
            // can show occurrence-accurate info and gate edit/delete through the
            // "This event / Entire series" scope dialog. Highlight the whole series.
            selectedEventId.value = event.originalEventId || event.id;
            emit('event-click', { event, jsEvent: e });
        };

        // Drag Logic (Simplified forwarding)
        const startDrag = (event, e, action) => {
            if (props.readOnly) return;
            if (e.button !== 0) return;

            // G10: allow drag for recurring instances — store the masterId for drop handling.
            dragState.value = {
                eventId: event.id,
                masterId: event.isRecurringInstance ? event.originalEventId : null,
                occurrenceStart: event.isRecurringInstance ? event.occurrenceStart : null,
                isRecurringInstance: !!event.isRecurringInstance,
                isDragging: false,
                wasDragging: false,
                startY: e.clientY,
                originalStart: ms(event.start),
                originalEnd: ms(event.end),
                action: action,
                ghostEvent: event,
                mouseX: e.clientX,
                mouseY: e.clientY
            };
        };

        const onDrag = (e) => {
            if (!dragState.value.eventId) return;
            if (!dragState.value.isDragging) {
                const deltaY = Math.abs(e.clientY - dragState.value.startY);
                const deltaX = Math.abs(e.clientX - dragState.value.mouseX);
                if (deltaY > 5 || deltaX > 5) {
                    dragState.value.isDragging = true;
                }
                else return;
            }
            dragState.value.mouseX = e.clientX;
            dragState.value.mouseY = e.clientY;

            // For recurring instances (G10), we don't mutate the events array during drag —
            // visuals update via dragState; actual mutation happens on drop via occurrence-drag emit.
            if (dragState.value.isRecurringInstance) return;

            const event = props.events.find(ev => ev.id === dragState.value.eventId);
            if (!event) return;

            const origStartMs = ms(dragState.value.originalStart);
            const origEndMs = ms(dragState.value.originalEnd);
            const duration = origEndMs - origStartMs;

            if (dragState.value.action === 'time-move') {
                 const deltaPixels = e.clientY - dragState.value.startY;
                 const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;
                 const newStartTime = df.addMinutes(origStartMs, deltaMinutes);

                 event.start = newStartTime.getTime();
                 event.end = new Date(newStartTime.getTime() + duration).getTime();
            } else if (dragState.value.action === 'resize') {
                 // Drag the bottom handle to extend/shorten; snap end to 30 min,
                 // keep it at least 30 min after the start.
                 const deltaPixels = e.clientY - dragState.value.startY;
                 const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;
                 let newEnd = df.addMinutes(origEndMs, deltaMinutes).getTime();
                 const minEnd = origStartMs + 30 * 60 * 1000;
                 if (newEnd < minEnd) newEnd = minEnd;

                 event.start = origStartMs;
                 event.end = newEnd;
            } else if (dragState.value.action === 'resize-top') {
                 // G8: Top handle adjusts start time; 30-min snap, min 30 min duration,
                 // start can't cross the end.
                 const deltaPixels = e.clientY - dragState.value.startY;
                 const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;
                 let newStart = df.addMinutes(origStartMs, deltaMinutes).getTime();
                 const maxStart = origEndMs - 30 * 60 * 1000;
                 if (newStart > maxStart) newStart = maxStart;

                 event.start = newStart;
                 event.end = origEndMs;
            } else if (dragState.value.action === 'month-move') {
                 // Map the cursor to the day cell under it and shift the event by
                 // whole days, preserving the time-of-day and duration.
                 const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-date]');
                 if (cell && cell.dataset.date) {
                     const targetDay = df.startOfDay(new Date(cell.dataset.date));
                     const dayDelta = df.differenceInCalendarDays(targetDay, df.startOfDay(origStartMs));
                     if (dayDelta !== 0) {
                         const newStart = df.addDays(origStartMs, dayDelta).getTime();
                         event.start = newStart;
                         event.end = newStart + duration;
                     } else {
                         event.start = origStartMs;
                         event.end = origEndMs;
                     }
                 }
            }
        };

        const stopDrag = (e) => {
            if (!dragState.value.eventId) return;
            if (dragState.value.isDragging) {
                if (dragState.value.isRecurringInstance) {
                    // G10: compute where the instance landed and emit occurrence-drag.
                    // The visual will revert (we never mutated the events array for instances).
                    const origStartMs = ms(dragState.value.originalStart);
                    const origEndMs = ms(dragState.value.originalEnd);
                    const duration = origEndMs - origStartMs;
                    let newStart = origStartMs;
                    let newEnd = origEndMs;

                    if (dragState.value.action === 'time-move') {
                        const deltaPixels = e.clientY - dragState.value.startY;
                        const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;
                        newStart = df.addMinutes(origStartMs, deltaMinutes).getTime();
                        newEnd = newStart + duration;
                    } else if (dragState.value.action === 'resize') {
                        const deltaPixels = e.clientY - dragState.value.startY;
                        const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;
                        newEnd = Math.max(df.addMinutes(origEndMs, deltaMinutes).getTime(), origStartMs + 30 * 60 * 1000);
                        newStart = origStartMs;
                    } else if (dragState.value.action === 'resize-top') {
                        const deltaPixels = e.clientY - dragState.value.startY;
                        const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;
                        newStart = Math.min(df.addMinutes(origStartMs, deltaMinutes).getTime(), origEndMs - 30 * 60 * 1000);
                        newEnd = origEndMs;
                    } else if (dragState.value.action === 'month-move') {
                        const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-date]');
                        if (cell && cell.dataset.date) {
                            const targetDay = df.startOfDay(new Date(cell.dataset.date));
                            const dayDelta = df.differenceInCalendarDays(targetDay, df.startOfDay(origStartMs));
                            newStart = df.addDays(origStartMs, dayDelta).getTime();
                            newEnd = newStart + duration;
                        }
                    }

                    if (newStart !== origStartMs || newEnd !== origEndMs) {
                        emit('occurrence-drag', {
                            masterId: dragState.value.masterId,
                            occurrenceStart: dragState.value.occurrenceStart,
                            newStart,
                            newEnd
                        });
                    }
                } else {
                    const event = props.events.find(ev => ev.id === dragState.value.eventId);
                    if (event) emit('update:events', [...props.events]);
                }
            }
            const wasDragging = dragState.value.isDragging;
            dragState.value = { eventId: null, isDragging: false, wasDragging, action: 'move' };
            setTimeout(() => dragState.value.wasDragging = false, 50);
        };

        // G9: handler for drag-select-create events from month-view and time-grid-view.
        const handleDragSelectCreate = (payload) => {
            if (props.readOnly) return;
            emit('event-create', payload);
        };

        // Time Indicator
        const currentTimeTop = ref(0);
        const updateTimeIndicator = () => {
            const now = new Date();
            currentTimeTop.value = ((now.getHours() * 60 + now.getMinutes()) / 60 - hourStart.value) * 50;
        };
        
        onMounted(() => {
            window.addEventListener('mousemove', onDrag);
            window.addEventListener('mouseup', stopDrag);
            setInterval(updateTimeIndicator, 60000);
            updateTimeIndicator();
        });
        onUnmounted(() => {
            window.removeEventListener('mousemove', onDrag);
            window.removeEventListener('mouseup', stopDrag);
        });

        // React to settings that may arrive after async calendar load
        // (e.g. a saved default view / deep-linked date resolved post-fetch).
        watch(() => props.initialView, (v) => {
            if (v && views.includes(v)) currentView.value = v;
        });
        watch(() => props.selectedDate, (v) => {
            if (v) currentDate.value = new Date(v);
        });

        // Surface the current view + date to the parent so it can build a
        // shareable "current view" URL and react to navigation.
        watch([currentView, currentDate], ([view, date]) => {
            emit('view-change', { view, date: new Date(date).toISOString() });
        }, { immediate: true });

        return {
            currentView, views, customLabel, currentTitle, weekDays, monthCells, visibleDates,
            yearMonths, agendaSections, hourStart, hourCount,
            customUnitIsWeeks, customMonths, customWeeks,
            prev, next, today, changeView, goToMonth,
            getEventsForDate, getMultiDayEventsForDate, getEventsWithLayout, getTimedEventsWithLayout,
            getAllDayEventsForDate, allDayEventsForView,
            getEventStyle, getWeekEventPosition, getGhostStyle, formatTime,
            createMonthEvent, createTimeEvent, startDrag, selectEvent, handleDragSelectCreate,
            dragState, eventCursor, currentTimeTop, selectedEventId, isToday, isSameDay
        };
    }
};
