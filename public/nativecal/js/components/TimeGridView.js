export default {
    props: [
        'currentView', 'visibleDates', 'weekDays', 'isToday', 
        'currentTimeTop', 'dragState', 'selectedEventId', 'eventCursor',
        'getEventsWithLayout', 'getEventStyle', 'getWeekEventPosition', 'getGhostStyle', 'formatTime', 'isSameDay', 'timeFormat'
    ],
    emits: ['create-time-event', 'start-drag', 'select-event'],
    methods: {
        formatTimeLabel(hours) {
            const date = new Date();
            date.setHours(hours, 0, 0, 0);
            return this.formatTime(date.getTime());
        }
    },
    template: `
        <div class="h-full flex flex-col">
            <!-- Header Row -->
            <div class="border-b border-gray-200 bg-white flex-shrink-0 grid"
                 :style="\`grid-template-columns: 60px repeat(\${visibleDates.length}, 1fr)\`">
                <div class="border-r border-gray-200 p-2"></div> <!-- Gutter -->
                <div v-for="(date, idx) in visibleDates" :key="idx" 
                     class="p-2 text-center border-r border-gray-100">
                    <div class="text-xs font-semibold text-gray-500 uppercase">{{ weekDays[date.getDay()] }}</div>
                    <div class="text-xl font-light w-8 h-8 mx-auto rounded-full flex items-center justify-center" 
                         :class="{'bg-blue-600 text-white font-bold': isToday(date)}">
                        {{ date.getDate() }}
                    </div>
                </div>
            </div>

            <!-- Scrollable Area -->
            <div class="flex-1 overflow-y-auto relative" ref="timeScroll">
                <div class="time-grid relative"
                     :style="\`grid-template-columns: 60px repeat(\${visibleDates.length}, 1fr)\`">
                    
                    <!-- Time Labels (Left Gutter) -->
                    <div class="flex flex-col text-xs text-gray-400 text-right pr-2 pt-[-0.5rem] bg-white sticky left-0 z-10 border-r border-gray-200">
                        <div v-for="h in 24" :key="h" class="h-[50px] -mt-2.5 bg-white select-none">
                            {{ formatTimeLabel(h-1) }}
                        </div>
                    </div>
                    
                    <!-- Day Columns -->
                    <div v-for="(date, idx) in visibleDates" :key="idx" 
                         class="time-col relative"
                         :data-date="date.toISOString()"
                         @click="$emit('create-time-event', date, $event)">
                        
                        <!-- Grid lines -->
                        <div v-for="h in 24" :key="h" class="hour-row pointer-events-none"></div>
                        
                        <!-- Current Time Indicator -->
                        <div v-if="isToday(date)" class="absolute w-full h-0.5 bg-red-500 z-30 pointer-events-none flex items-center"
                             :style="{ top: currentTimeTop + 'px' }">
                             <div class="w-2 h-2 bg-red-500 rounded-full -ml-1"></div>
                        </div>

                        <!-- Original Position Ghost (When Dragging) -->
                        <div v-if="dragState.isDragging && isSameDay(date, new Date(dragState.originalStart)) && dragState.action === 'time-move'"
                             class="absolute inset-x-1 rounded border-2 border-gray-400 border-dashed bg-gray-100 opacity-60 pointer-events-none z-0"
                             :style="getGhostStyle()">
                        </div>

                        <!-- Absolute Events -->
                        <div v-for="event in getEventsWithLayout(date)" :key="event.id" 
                             class="event-card absolute p-1 text-xs inset-x-1 rounded overflow-hidden border-l-4"
                             :class="{
                                 'dragging-active': dragState.eventId === event.id && dragState.isDragging, 
                                 'dragging-move-active': dragState.eventId === event.id && dragState.isDragging && dragState.action === 'time-move',
                                 'ring-2 ring-offset-1 ring-black': selectedEventId === event.id
                             }"
                             :style="[getEventStyle(event, true), getWeekEventPosition(event), { cursor: eventCursor }]"
                             @mousedown.stop="$emit('start-drag', event, $event, 'time-move')"
                             @click.stop="$emit('select-event', event, $event)">
                            <div class="event-text-content">
                                <div class="font-bold leading-tight pointer-events-none">{{ event.title }}</div>
                                <div class="opacity-75 text-[10px] pointer-events-none">{{ formatTime(event.start) }} - {{ formatTime(event.end) }}</div>
                            </div>
                            <!-- Resize Handle -->
                            <div class="resize-handle absolute bottom-0 inset-x-0 h-2 z-20"
                                 @mousedown.stop="$emit('start-drag', event, $event, 'resize')"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `
};