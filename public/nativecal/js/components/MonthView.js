export default {
    props: ['cells', 'weekDays', 'dragState', 'getEventsForDate', 'getEventStyle', 'isToday'],
    emits: ['create-event', 'start-drag', 'select-event'],
    template: `
        <div class="h-full flex flex-col overflow-y-auto">
            <!-- Headers -->
            <div class="grid grid-cols-7 border-b border-gray-200 bg-gray-50">
                <div v-for="day in weekDays" :key="day" class="py-2 text-center text-sm font-semibold text-gray-500 uppercase tracking-wide">
                    {{ day }}
                </div>
            </div>
            <!-- Grid -->
            <div class="calendar-grid flex-1">
                <div v-for="(cell, idx) in cells" :key="idx" 
                     class="calendar-cell relative group hover:bg-gray-50 flex flex-col gap-1 cursor-pointer"
                     :class="{'bg-gray-50/50': !cell.isCurrentMonth, 'bg-blue-50': isToday(cell.date)}"
                     :data-date="cell.date.toISOString()"
                     @click.self="$emit('create-event', cell.date)">
                    
                    <span class="text-xs font-medium p-1 ml-auto rounded-full w-7 h-7 flex items-center justify-center"
                          :class="isToday(cell.date) ? 'bg-blue-600 text-white' : 'text-gray-700'">
                        {{ cell.dayNumber }}
                    </span>

                    <!-- Month Events -->
                    <div v-for="event in getEventsForDate(cell.date)" :key="event.id"
                         class="px-1.5 py-0.5 text-xs rounded truncate cursor-pointer shadow-sm border-l-2 hover:brightness-95 transition-all select-none"
                         :class="{'is-dragging': dragState.eventId === event.id}"
                         :style="getEventStyle(event)"
                         @mousedown.stop="$emit('start-drag', event, $event, 'month-move')"
                         @click.stop="$emit('select-event', event, $event)">
                        {{ event.title }}
                    </div>
                </div>
            </div>
        </div>
    `
};
