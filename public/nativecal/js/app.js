import { createApp, ref, computed, onMounted, onUnmounted } from 'https://unpkg.com/vue@3/dist/vue.esm-browser.prod.js';
import AppTopbar from './components/AppTopbar.js';
import CalendarToolbar from './components/CalendarToolbar.js';
import MonthView from './components/MonthView.js';
import TimeGridView from './components/TimeGridView.js';
import SettingsModal from './components/SettingsModal.js';
import EventEditor from './components/EventEditor.js';
import EventPreview from './components/EventPreview.js';
import { toDateTimeLocalString, formatTime, formatDuration } from './utils.js';

const df = window.dateFns;

createApp({
    components: {
        'settings-modal': SettingsModal,
        'app-topbar': AppTopbar,
        'calendar-toolbar': CalendarToolbar,
        'month-view': MonthView,
        'time-grid-view': TimeGridView,
        'event-editor': EventEditor,
        'event-preview': EventPreview
    },
    setup() {
        const currentView = ref('Month'); // Default view
        const views = ['Day', 'Week', 'Month', 'Year', 'Agenda'];
        const currentDate = ref(new Date());
        const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const notification = ref('');
        const selectedEventId = ref(null);
        const popupPosition = ref({ top: 0, left: 0 });
        const isEditorOpen = ref(false);
        const editorForm = ref({ id: null, title: '', description: '', start: '', end: '', type: 1, recurrencerule: '' });
        const timeFormat = ref('12'); // '12' for AM/PM, '24' for military
        const showSettings = ref(false);
        const calendarTitle = ref('My Schedule');
        
        // ----------------------------------------------------------------
        // Data
        // ----------------------------------------------------------------
        const events = ref([
            { id: 1, title: 'Morning Standup', start: new Date().setHours(9, 0, 0, 0), end: new Date().setHours(9, 30, 0, 0), type: 1 },
            { id: 2, title: 'Deep Work', start: new Date().setHours(10, 0, 0, 0), end: new Date().setHours(12, 0, 0, 0), type: 2 },
            { id: 3, title: 'Lunch', start: new Date().setHours(12, 30, 0, 0), end: new Date().setHours(13, 30, 0, 0), type: 3 },
            { id: 4, title: 'Client Meeting', start: new Date().setHours(14, 0, 0, 0), end: new Date().setHours(15, 0, 0, 0), type: 4 },
        ]);

        const colors = ["#3f51b5", "#e3165b", "#ff6652", "#4caf50", "#ff9800", "#03a9f4", "#9e9e9e", "#27282f"];

        // ----------------------------------------------------------------
        // Computed Props
        // ----------------------------------------------------------------
        // Drag & Drop State (Defined early for computed usage)
        const dragState = ref({
            eventId: null,
            isDragging: false,
            wasDragging: false, // New flag to prevent click-after-drag
            startY: 0, // For Time Grid
            originalStart: 0,
            originalEnd: 0,
            action: 'move', // 'time-move', 'month-move', 'resize'
            ghostEvent: null, // For Month Move
            mouseX: 0,
            mouseY: 0
        });

        const eventCursor = computed(() => {
            if (dragState.value.isDragging && dragState.value.eventId) {
                return dragState.value.action === 'resize' ? 'ns-resize' : 'grabbing';
            }
            return 'pointer';
        });

        const currentTitle = computed(() => {
            if (currentView.value === 'Year') return df.format(currentDate.value, 'yyyy');
            if (currentView.value === 'Day') return df.format(currentDate.value, 'MMMM d, yyyy');
            return df.format(currentDate.value, 'MMMM yyyy');
        });

        const popupStyle = computed(() => {
            // Keep popup within bounds roughly
            let left = popupPosition.value.left;
            let top = popupPosition.value.top;
            
            // Adjust if too close to right edge (simplistic)
            if (window.innerWidth - left < 300) left -= 300;
            // Adjust if too close to bottom
            if (window.innerHeight - top < 200) top -= 200;
            
            return {
                top: `${top}px`,
                left: `${left}px`
            };
        });

        const getEventById = (id) => events.value.find(e => e.id === id);

        // Month View Logic
        const monthCells = computed(() => {
            const start = df.startOfMonth(currentDate.value);
            const end = df.endOfMonth(currentDate.value);
            const days = df.eachDayOfInterval({ start, end });
            const startDay = df.getDay(start);
            const prevMonthDays = [];
            for(let i = 0; i < startDay; i++) {
                prevMonthDays.unshift({
                    date: df.subDays(start, i + 1),
                    dayNumber: df.getDate(df.subDays(start, i + 1)),
                    isCurrentMonth: false
                });
            }
            const currentMonthDays = days.map(d => ({ date: d, dayNumber: df.getDate(d), isCurrentMonth: true }));
            // Pad end
            const totalCells = 42; // 6 rows
            const remaining = totalCells - (prevMonthDays.length + currentMonthDays.length);
            const nextMonthDays = [];
            for(let i = 1; i <= remaining; i++) {
                nextMonthDays.push({
                    date: df.addDays(end, i),
                    dayNumber: df.getDate(df.addDays(end, i)),
                    isCurrentMonth: false
                });
            }
            
            return [...prevMonthDays, ...currentMonthDays, ...nextMonthDays];
        });

        // Week/Day View Logic
        const visibleDates = computed(() => {
            if (currentView.value === 'Day') {
                return [currentDate.value];
            }
            // Week view
            const start = df.startOfWeek(currentDate.value);
            return Array.from({ length: 7 }, (_, i) => df.addDays(start, i));
        });

        // Year View Logic
        const yearMonths = computed(() => {
            const yearStart = df.startOfYear(currentDate.value);
            const months = df.eachMonthOfInterval({
                start: yearStart,
                end: df.endOfYear(currentDate.value)
            });

            return months.map(m => {
                const start = df.startOfMonth(m);
                const end = df.endOfMonth(m);
                const days = df.eachDayOfInterval({ start, end });
                return {
                    name: df.format(m, 'MMMM'),
                    date: m,
                    startPad: df.getDay(start),
                    days: days.map(d => ({
                        date: d,
                        dayNumber: df.getDate(d),
                        hasEvents: events.value.some(e => df.isSameDay(new Date(e.start), d))
                    }))
                };
            });
        });

        // Agenda View Logic
        const agendaEvents = computed(() => {
            // Sort all events by start date
            const sorted = [...events.value].sort((a, b) => a.start - b.start);
            
            // Group by date
            const groups = {};
            sorted.forEach(event => {
                const dateKey = df.format(new Date(event.start), 'yyyy-MM-dd');
                if (!groups[dateKey]) {
                    groups[dateKey] = {
                        date: new Date(event.start),
                        formattedDate: df.format(new Date(event.start), 'EEEE, MMMM d'),
                        isToday: df.isSameDay(new Date(event.start), new Date()),
                        events: []
                    };
                }
                groups[dateKey].events.push(event);
            });
            return groups; // Object (not ordered), usually okay for v-for but better as array
        });

        // ----------------------------------------------------------------
        // Methods: Navigation
        // ----------------------------------------------------------------
        const changeView = (view) => {
            currentView.value = view;
            selectedEventId.value = null; // Close preview
        };

        const prev = () => {
            if (currentView.value === 'Year') currentDate.value = df.subYears(currentDate.value, 1);
            else if (currentView.value === 'Month') currentDate.value = df.subMonths(currentDate.value, 1);
            else if (currentView.value === 'Week') currentDate.value = df.subWeeks(currentDate.value, 1);
            else currentDate.value = df.subDays(currentDate.value, 1);
            selectedEventId.value = null; // Close preview
        };
        const next = () => {
            if (currentView.value === 'Year') currentDate.value = df.addYears(currentDate.value, 1);
            else if (currentView.value === 'Month') currentDate.value = df.addMonths(currentDate.value, 1);
            else if (currentView.value === 'Week') currentDate.value = df.addWeeks(currentDate.value, 1);
            else currentDate.value = df.addDays(currentDate.value, 1);
            selectedEventId.value = null; // Close preview
        };
        const today = () => {
            currentDate.value = new Date();
            selectedEventId.value = null; // Close preview
        };
        const isToday = (date) => df.isSameDay(date, new Date());
        const goToMonth = (date) => {
            currentDate.value = date;
            currentView.value = 'Month';
            selectedEventId.value = null; // Close preview
        };

        const toggleSettings = () => {
            showSettings.value = !showSettings.value;
        };

        const updateTimeFormat = (val) => {
            timeFormat.value = val;
        };

        const editCalendarTitle = () => {
            const newTitle = prompt("Enter calendar name:", calendarTitle.value);
            if (newTitle) calendarTitle.value = newTitle;
        };

        // ----------------------------------------------------------------
        // Methods: Event Logic
        // ----------------------------------------------------------------
        const getEventsForDate = (date) => {
            return events.value.filter(e => df.isSameDay(new Date(e.start), date));
        };

        // Layout Algorithm for Week/Day View
        const getEventsWithLayout = (date) => {
            const dayEvents = getEventsForDate(date).map(e => ({...e})); // Shallow copy to attach layout props
            if (dayEvents.length === 0) return [];

            // Sort by start time, then end time (descending duration)
            dayEvents.sort((a, b) => a.start - b.start || b.end - a.end);

            const columns = [];
            dayEvents.forEach(ev => {
                let placed = false;
                for (let i = 0; i < columns.length; i++) {
                    const col = columns[i];
                    
                    const hasOverlap = col.some(existing => {
                        return Math.max(existing.start, ev.start) < Math.min(existing.end, ev.end);
                    });
                    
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
                ev.style = {
                    left: (ev.colIndex * widthPercent) + '%',
                    width: (widthPercent * 0.8) + '%' // Events take 80% of their column space
                };
            });
            
            return dayEvents;
        };

        // Wrapper for formatTime to pass dependencies
        const formatTimeWrapper = (timestamp) => formatTime(timestamp, timeFormat.value, df);

        const getEventStyle = (event, isWeekView = false) => {
            const color = colors[(event.type - 1) % colors.length];
            if (isWeekView) {
                return { 
                    borderLeftColor: color, 
                    backgroundColor: color + '20', 
                    color: color,
                    ...event.style // Apply layout styles (left, width)
                };
            }
            return { backgroundColor: color, color: 'white' };
                };
        const getEventColor = (event) => colors[(event.type - 1) % colors.length];

        const getWeekEventPosition = (event) => {
            const start = new Date(event.start);
            const end = new Date(event.end);
            const startMinutes = start.getHours() * 60 + start.getMinutes();
            const endMinutes = end.getHours() * 60 + end.getMinutes();
            const top = (startMinutes / 60) * 50;
            const height = Math.max(((endMinutes - startMinutes) / 60) * 50, 20);
            return { top: `${top}px`, height: `${height}px` }; // Width/Left handled by layout style
        };
        
        const getGhostStyle = () => {
            const start = new Date(dragState.value.originalStart);
            const end = new Date(dragState.value.originalEnd);
            const startMinutes = start.getHours() * 60 + start.getMinutes();
            const endMinutes = end.getHours() * 60 + end.getMinutes();
            const top = (startMinutes / 60) * 50;
            const height = Math.max(((endMinutes - startMinutes) / 60) * 50, 20);
            return { top: `${top}px`, height: `${height}px`, width: '80%', left: '0%' }; // Ghost is left aligned 80% width
        };

        // ----------------------------------------------------------------
        // Interactions
        // ----------------------------------------------------------------
        const showToast = (msg) => {
            notification.value = msg;
            setTimeout(() => notification.value = '', 2000);
        }

        const createMonthEvent = (date) => {
            console.log('[createMonthEvent] triggered for', date);
            const start = df.setHours(date, 9);
            const end = df.setHours(date, 10);
            events.value.push({ id: Date.now(), title: 'New Event', start: start.getTime(), end: end.getTime(), type: Math.floor(Math.random() * 8) + 1 });
            showToast(`Created event on ${df.format(date, 'MMM d')}`);
        };

        const createTimeEvent = (date, event) => {
            console.log('[createTimeEvent] triggered. Dragging:', dragState.value.isDragging);
            if (dragState.value.isDragging) {
                console.log('[createTimeEvent] Blocked because dragging is active');
                return;
            }
            
            // Check if we just finished a drag (click often fires after drag release)
            if (dragState.value.wasDragging) {
                 console.log('[createTimeEvent] Blocked because we just finished dragging');
                 dragState.value.wasDragging = false;
                 return;
            }

            // Ensure click wasn't on an event (extra safety)
            // Note: @click.stop on event-card should prevent this, but this is a fallback
            if (event.target.closest('.event-card')) {
                console.log('[createTimeEvent] Blocked because target is event-card');
                return;
            }
            
            // Clear previous selection
            selectedEventId.value = null;

            const rect = event.currentTarget.getBoundingClientRect();
            const y = event.clientY - rect.top;
            const hoursFloat = y / 50;
            const hours = Math.floor(hoursFloat);
            const roundedMinutes = 0; // Snap to the hour start
            const start = df.set(date, { hours: hours, minutes: roundedMinutes });
            const end = df.addMinutes(start, 60);
            const newEvent = { id: Date.now(), title: '(No Title)', start: start.getTime(), end: end.getTime(), type: Math.floor(Math.random() * 8) + 1 };
            events.value.push(newEvent);
            selectedEventId.value = newEvent.id; // Select newly created
            showToast(`Created at ${df.format(start, 'h:mm a')}`);
        };

        const openEditor = (id) => {
            const event = getEventById(id);
            if (event) {
                // Clone event and format dates for inputs
                editorForm.value = { 
                    ...event,
                    start: toDateTimeLocalString(event.start),
                    end: toDateTimeLocalString(event.end)
                };
                isEditorOpen.value = true;
                selectedEventId.value = null; // Close preview
            }
        };

        const editEvent = (event) => {
            // Legacy double click handler if needed, now redirected to openEditor
            openEditor(event.id);
        };

        const selectEvent = (event, e) => {
            console.log('[selectEvent] triggered for', event.id);
            if (dragState.value.isDragging || dragState.value.wasDragging) return;
            selectedEventId.value = event.id;
            
            // Calculate popup position
            if (e) {
                // Position relative to viewport
                const rect = e.currentTarget.getBoundingClientRect();
                // Place to the right or bottom of the element
                popupPosition.value = {
                    top: rect.bottom + 10,
                    left: rect.left + (rect.width / 2)
                };
            }
        };

        const closePreview = () => {
            selectedEventId.value = null;
        };

        const deleteEvent = (id) => {
            if(confirm("Delete this event?")) {
                events.value = events.value.filter(e => e.id !== id);
                selectedEventId.value = null;
            }
        };

        const closeEditor = () => {
            isEditorOpen.value = false;
        };

        const saveEvent = () => {
            const index = events.value.findIndex(e => e.id === editorForm.value.id);
            if (index !== -1) {
                // Convert back to timestamps
                const updatedEvent = { 
                    ...editorForm.value,
                    start: new Date(editorForm.value.start).getTime(),
                    end: new Date(editorForm.value.end).getTime()
                };
                events.value[index] = updatedEvent;
                showToast('Event saved');
            }
            closeEditor();
        };

        // ----------------------------------------------------------------
        // Drag & Drop (Unified)
        // ----------------------------------------------------------------
        const startDrag = (event, e, action) => {
            console.log('[startDrag] action:', action, 'id:', event.id);
            if (e.button !== 0) return;
            dragState.value = {
                eventId: event.id,
                isDragging: false,
                wasDragging: false,
                startY: e.clientY,
                originalStart: event.start,
                originalEnd: event.end,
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
                console.log(`[onDrag] Check threshold: dx=${deltaX}, dy=${deltaY}`);
                
                // Threshold check to prevent accidental micro-drags on click
                if (deltaY > 5 || deltaX > 5) {
                    console.log('[onDrag] Drag started (threshold passed)');
                    dragState.value.isDragging = true;
                } else {
                    return;
                }
            }

            // Update Mouse Position for Month Ghost
            dragState.value.mouseX = e.clientX;
            dragState.value.mouseY = e.clientY;

            const event = events.value.find(ev => ev.id === dragState.value.eventId);
            if (!event) return;

            // Time Grid Logic (Move/Resize)
            if (dragState.value.action === 'time-move' || dragState.value.action === 'resize') {
                const deltaPixels = e.clientY - dragState.value.startY;
                const deltaMinutes = Math.round((deltaPixels / 50) * 60 / 30) * 30;

                if (dragState.value.action === 'time-move') {
                    const duration = dragState.value.originalEnd - dragState.value.originalStart;
                    
                    // Calculate time based on original + delta (vertical move)
                    const newStartTime = df.addMinutes(dragState.value.originalStart, deltaMinutes);
                    const newHours = newStartTime.getHours();
                    const newMinutes = newStartTime.getMinutes();
                    
                    // Find target column (horizontal move)
                    const target = document.elementFromPoint(e.clientX, e.clientY);
                    let targetDate = null;
                    if (target) {
                        const col = target.closest('.time-col');
                        if (col && col.dataset.date) {
                            targetDate = new Date(col.dataset.date);
                        }
                    }
                    
                    // Use target date if found, else keep current event date
                    const baseDate = targetDate ? targetDate : new Date(event.start);
                    
                    const newStart = df.set(baseDate, {
                        hours: newHours,
                        minutes: newMinutes
                    });
                    
                    event.start = newStart.getTime();
                    event.end = new Date(newStart.getTime() + duration).getTime();

                } else if (dragState.value.action === 'resize') {
                    let newEnd = df.addMinutes(dragState.value.originalEnd, deltaMinutes);
                    const start = new Date(dragState.value.originalStart);
                    if (df.differenceInMinutes(newEnd, start) < 15) newEnd = df.addMinutes(start, 15);
                    event.end = newEnd.getTime();
                }
            }
            // Month Move Logic handled in stopDrag (Drop)
        };

        const stopDrag = (e) => {
            console.log('[stopDrag] isDragging:', dragState.value.isDragging);
            if (!dragState.value.eventId) {
                return;
            }
            
            const wasDragging = dragState.value.isDragging;

            if (wasDragging) {
                // Handle Drop logic
                if (dragState.value.action === 'month-move') {
                    // ... (Month drop logic) ...
                    const target = document.elementFromPoint(e.clientX, e.clientY);
                    const cell = target.closest('.calendar-cell');
                    if (cell && cell.dataset.date) {
                        const targetDate = new Date(cell.dataset.date);
                        const event = events.value.find(ev => ev.id === dragState.value.eventId);
                        if (event) {
                            const duration = event.end - event.start;
                            const newStart = df.set(targetDate, {
                                hours: new Date(event.start).getHours(),
                                minutes: new Date(event.start).getMinutes()
                            });
                            event.start = newStart.getTime();
                            event.end = newStart.getTime() + duration;
                            showToast(`Moved to ${df.format(targetDate, 'MMM d')}`);
                        }
                    }
                } else {
                    const action = dragState.value.action === 'resize' ? 'resized' : 'moved';
                    showToast(`Event ${action}`);
                }
            }

            // Reset state, but keep wasDragging true momentarily for click handlers
            dragState.value = { 
                eventId: null, 
                isDragging: false, 
                wasDragging: wasDragging, // Preserve this!
                action: 'move' 
            };
            
            // Clear wasDragging after a microtask to let click events fire and see the flag
            setTimeout(() => {
                dragState.value.wasDragging = false;
            }, 50);
        };

        // ----------------------------------------------------------------
        // Time Indicator & Init
        // ----------------------------------------------------------------
        const currentTimeTop = ref(0);
        const updateTimeIndicator = () => {
            const now = new Date();
            currentTimeTop.value = ((now.getHours() * 60 + now.getMinutes()) / 60) * 50;
        };

        let timer;
        onMounted(() => {
            updateTimeIndicator();
            timer = setInterval(updateTimeIndicator, 60000);
            setTimeout(() => {
                const scroll = document.querySelector('.overflow-y-auto.relative');
                if(scroll) scroll.scrollTop = 350; 
            }, 100);
            
            // Global event listeners for drag
            window.addEventListener('mousemove', onDrag);
            window.addEventListener('mouseup', stopDrag);
        });
        onUnmounted(() => {
            clearInterval(timer);
            window.removeEventListener('mousemove', onDrag);
            window.removeEventListener('mouseup', stopDrag);
        });

        return {
            currentView, views, currentTitle, weekDays, monthCells, visibleDates, yearMonths, agendaEvents,
            prev, next, today, isToday, changeView, goToMonth,
            events, getEventsForDate, getEventsWithLayout, getEventStyle, getWeekEventPosition, getGhostStyle, formatTime: formatTimeWrapper, formatDuration, getEventColor,
            createMonthEvent, createTimeEvent, editEvent, selectEvent, selectedEventId,
            closePreview, openEditor, closeEditor, saveEvent, deleteEvent, isEditorOpen, editorForm, popupStyle, getEventById, toDateTimeLocalString,
            startDrag, onDrag, stopDrag, dragState,
            currentTimeTop, notification, eventCursor, timeFormat, showSettings, toggleSettings, updateTimeFormat, calendarTitle, editCalendarTitle,
            isSameDay: (d1, d2) => df.isSameDay(d1, d2),
            colors, df // Export dependencies for templates
        }
    }
}).mount('#app');