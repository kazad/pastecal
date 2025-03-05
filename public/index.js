// nanoid library
let nanoid = (t = 21) => {
  let e = "",
    r = crypto.getRandomValues(new Uint8Array(t));
  for (; t--;) {
    let n = 63 & r[t];
    e +=
      n < 36
        ? n.toString(36)
        : n < 62
          ? (n - 26).toString(36).toUpperCase()
          : n < 63
            ? nanoid(1) // replace with another random character
            : nanoid(1);
  }
  return e;
};

var Utils = {};
var calendar; // Global calendar variable

Utils.nanoid = nanoid;

// can we make this a mutator, where the get/set of a property on this automatically syncs to localstorage?
// TODO: find localstorage sync?
class RecentCalendars {
    constructor() {
        this.load();
    }

    load() {
        this.items = JSON.parse(localStorage.getItem('recentCalendars')) || [];
    }

    save() {
        localStorage.setItem('recentCalendars', JSON.stringify(this.items));
    }

    add(id, title) {
        // Remove if exists
        this.items = this.items.filter(item => item.id !== id);
        
        // Add to front
        this.items.unshift({
            id: id,
            title: title || id,
            pinned: false,
            lastVisited: new Date().toISOString()
        });

        // Keep only last 10 unpinned items
        const pinnedItems = this.items.filter(item => item.pinned);
        const unpinnedItems = this.items.filter(item => !item.pinned).slice(0, 10);
        this.items = [...pinnedItems, ...unpinnedItems];

        this.save();
    }

    remove(id) {
        this.items = this.items.filter(item => item.id !== id);
        this.save();
    }

    togglePin(id) {
        const item = this.items.find(item => item.id === id);
        if (item) {
            item.pinned = !item.pinned;
            this.save();
        }
    }

    getAll() {
        return [...this.items].sort((a, b) => {
            // Pinned items first
            if (a.pinned && !b.pinned) return -1;
            if (!a.pinned && b.pinned) return 1;
            // Then by last visited
            return new Date(b.lastVisited) - new Date(a.lastVisited);
        });
    }
}

var _calstore = _calstore ?? {};

Utils.init = function () {
  _calstore = _calstore ?? JSON.parse(localStorage.getItem("_calstore")) ?? {};
  _calstore.events = _calstore.events ?? [];
  Utils.sync();
  console.log(_calstore);

  // Initialize FullCalendar
  const calendarEl = document.getElementById('calendar');
  calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: 'timeGridWeek',
    headerToolbar: {
      left: 'prev,next',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek'
    },
    slotMinTime: '05:00:00',
    editable: true,
    selectable: true,
    selectMirror: true,
    dayMaxEvents: true,
    events: Utils.getEvents().map(Utils.convertToFullCalendarEvent),
    eventClick: function(info) {
      console.log("eventClick", info);
      Utils.showEventPopup(info);
    },
    select: function(info) {
      console.log("select", info);
      Utils.showEventForm({
        start: info.start,
        end: info.end,
        allDay: info.allDay
      });
    },
    eventDrop: function(info) {
      console.log("eventDrop", info);
      const updatedEvent = {
        id: info.event.id,
        start: info.event.start,
        end: info.event.end || new Date(info.event.start.getTime() + 60*60*1000), // Default 1 hour
        title: info.event.title,
        type: info.event.extendedProps.type || 1
      };
      Utils.updateEvent(updatedEvent);
    },
    eventResize: function(info) {
      console.log("eventResize", info);
      const updatedEvent = {
        id: info.event.id,
        start: info.event.start,
        end: info.event.end,
        title: info.event.title,
        type: info.event.extendedProps.type || 1
      };
      Utils.updateEvent(updatedEvent);
    },
    eventDidMount: function(info) {
      // Apply event type styling
      const eventType = info.event.extendedProps.type || 1;
      info.el.classList.add(`event-type-${eventType}`);
    }
  });
  
  calendar.render();
};

// Convert our event format to FullCalendar format
Utils.convertToFullCalendarEvent = function(event) {
  return {
    id: event.id,
    title: event.title,
    start: event.start,
    end: event.end,
    extendedProps: {
      description: event.description,
      type: event.type || 1,
      recurrencerule: event.recurrencerule,
      recurrenceID: event.recurrenceID,
      recurrenceException: event.recurrenceException
    }
  };
};

// Show event popup when clicking on an event
Utils.showEventPopup = function(info) {
  // Remove any existing popup
  const existingPopup = document.querySelector('.event-popup');
  if (existingPopup) {
    existingPopup.remove();
  }
  
  const event = info.event;
  const rect = info.el.getBoundingClientRect();
  
  const popup = document.createElement('div');
  popup.className = 'event-popup';
  popup.style.left = `${rect.left + window.scrollX}px`;
  popup.style.top = `${rect.bottom + window.scrollY}px`;
  
  popup.innerHTML = `
    <div class="event-popup-header">
      <div class="event-popup-title">${event.title}</div>
      <div class="event-popup-close">×</div>
    </div>
    <div class="event-popup-content">
      <div>${new Date(event.start).toLocaleString()} - ${new Date(event.end || new Date(event.start.getTime() + 3600000)).toLocaleString()}</div>
      <div>${event.extendedProps.description || ''}</div>
    </div>
    <div class="event-popup-actions">
      <button class="event-popup-button event-popup-edit">Edit</button>
      <button class="event-popup-button event-popup-delete">Delete</button>
    </div>
  `;
  
  document.body.appendChild(popup);
  
  // Close popup when clicking outside
  document.addEventListener('click', function closePopup(e) {
    if (!popup.contains(e.target) && !info.el.contains(e.target)) {
      popup.remove();
      document.removeEventListener('click', closePopup);
    }
  });
  
  // Close button
  popup.querySelector('.event-popup-close').addEventListener('click', function() {
    popup.remove();
  });
  
  // Edit button
  popup.querySelector('.event-popup-edit').addEventListener('click', function() {
    popup.remove();
    Utils.showEventForm({
      id: event.id,
      title: event.title,
      start: event.start,
      end: event.end,
      description: event.extendedProps.description,
      type: event.extendedProps.type || 1
    });
  });
  
  // Delete button
  popup.querySelector('.event-popup-delete').addEventListener('click', function() {
    if (confirm('Are you sure you want to delete this event?')) {
      Utils.deleteEvent({ id: event.id });
      Utils.render();
      popup.remove();
    }
  });
};

// Show event form for creating/editing events
Utils.showEventForm = function(eventData) {
  // Remove any existing form
  const existingForm = document.querySelector('.event-form');
  if (existingForm) {
    existingForm.remove();
  }
  
  const isNew = !eventData.id;
  const form = document.createElement('div');
  form.className = 'event-form';
  
  const startDate = eventData.start ? new Date(eventData.start) : new Date();
  const endDate = eventData.end ? new Date(eventData.end) : new Date(startDate.getTime() + 60*60*1000);
  
  // Format dates for input fields
  const formatDateForInput = (date) => {
    return date.toISOString().slice(0, 16); // Format: YYYY-MM-DDTHH:MM
  };
  
  form.innerHTML = `
    <div class="event-form-content">
      <div class="event-form-header">
        <div class="event-form-title">${isNew ? 'Create Event' : 'Edit Event'}</div>
        <div class="event-form-close">×</div>
      </div>
      <div class="event-form-field">
        <label class="event-form-label">Title</label>
        <input type="text" class="event-form-input event-title" value="${eventData.title || ''}">
      </div>
      <div class="event-form-field">
        <label class="event-form-label">Start</label>
        <input type="datetime-local" class="event-form-input event-start" value="${formatDateForInput(startDate)}">
      </div>
      <div class="event-form-field">
        <label class="event-form-label">End</label>
        <input type="datetime-local" class="event-form-input event-end" value="${formatDateForInput(endDate)}">
      </div>
      <div class="event-form-field">
        <label class="event-form-label">Description</label>
        <textarea class="event-form-input event-description" rows="3">${eventData.description || ''}</textarea>
      </div>
      <div class="event-form-field">
        <label class="event-form-label">Event Type</label>
        <div class="event-type-selector">
          ${Array(8).fill().map((_, i) => {
            const typeNum = i + 1;
            return `<div class="event-type-option event-type-${typeNum} ${(eventData.type || 1) == typeNum ? 'selected' : ''}" data-type="${typeNum}"></div>`;
          }).join('')}
        </div>
      </div>
      <div class="event-form-actions">
        ${!isNew ? '<button class="event-form-button event-form-delete">Delete</button>' : ''}
        <button class="event-form-button event-form-cancel">Cancel</button>
        <button class="event-form-button event-form-save">Save</button>
      </div>
    </div>
  `;
  
  document.body.appendChild(form);
  
  // Close button
  form.querySelector('.event-form-close').addEventListener('click', function() {
    form.remove();
  });
  
  // Cancel button
  form.querySelector('.event-form-cancel').addEventListener('click', function() {
    form.remove();
  });
  
  // Event type selection
  const typeOptions = form.querySelectorAll('.event-type-option');
  typeOptions.forEach(option => {
    option.addEventListener('click', function() {
      typeOptions.forEach(opt => opt.classList.remove('selected'));
      this.classList.add('selected');
    });
  });
  
  // Save button
  form.querySelector('.event-form-save').addEventListener('click', function() {
    const title = form.querySelector('.event-title').value;
    const start = new Date(form.querySelector('.event-start').value);
    const end = new Date(form.querySelector('.event-end').value);
    const description = form.querySelector('.event-description').value;
    const type = parseInt(form.querySelector('.event-type-option.selected').dataset.type);
    
    if (!title) {
      alert('Please enter a title');
      return;
    }
    
    if (start >= end) {
      alert('End time must be after start time');
      return;
    }
    
    const eventToSave = {
      id: eventData.id || Utils.nanoid(8),
      title: title,
      start: start.toISOString(),
      end: end.toISOString(),
      description: description,
      type: type
    };
    
    if (isNew) {
      Utils.createEvent(eventToSave);
    } else {
      Utils.updateEvent(eventToSave);
    }
    
    Utils.render();
    form.remove();
  });
  
  // Delete button (for existing events)
  if (!isNew) {
    form.querySelector('.event-form-delete').addEventListener('click', function() {
      if (confirm('Are you sure you want to delete this event?')) {
        Utils.deleteEvent({ id: eventData.id });
        Utils.render();
        form.remove();
      }
    });
  }
};

Utils.sync = function () {
  localStorage.setItem("_calstore", JSON.stringify(_calstore));
  CalendarDataService.sync();
};
/*
schema:
  { 
  id: '1',
  calendarId: '1',
  title: 'my schedule',
  category: 'time',
  dueDateClass: '',
  start: '2018-01-18T22:30:00+09:00',
   end: '2018-01-19T02:30:00+09:00'
   }
*/

Utils.createEvent = function (e) {
  console.log("create event", e);
  var ev = {
    id: e.id ?? _calstore.events.length + 100,
    title: e.title,
    start: e.start instanceof Date ? e.start.toISOString() : e.start,
    end: e.end instanceof Date ? e.end.toISOString() : e.end,
    description: e.description || "",
    type: e.type || 1
  };

  _calstore.events.push(ev);
  Utils.sync();
};

Utils.updateEvent = function (e) {
  console.log("update event", e);
  Utils.deleteEvent(e);
  Utils.createEvent(e);
};

Utils.deleteEvent = function (e) {
  console.log("delete event", e);
  _calstore.events = _calstore.events.filter((ev) => ev.id != e.id);
  Utils.sync();
};

Utils.clearEvents = function () {
  _calstore.events = [];
  Utils.sync();
};

Utils.getEvents = function () {
  return _calstore.events;
};

Utils.render = function () {
  // Remove all events
  const events = calendar.getEvents();
  events.forEach(event => event.remove());
  
  // Add current events
  const currentEvents = Utils.getEvents().map(Utils.convertToFullCalendarEvent);
  calendar.addEventSource(currentEvents);
};

function parseHumanWrittenCalendar(entry) {
  const parsedResults = chrono.parse(entry, new Date(), { forwardDate: true });

  if (parsedResults.length === 0) {
    return { subject: entry, startDateTime: null, endDateTime: null };
  }

  const result = parsedResults[0];
  let startDate = result.start.date();
  let endDate = result.end ? result.end.date() : null;

  // Extract the parsed text and the remaining text
  const parsedText = result.text;
  let remainingText = entry.replace(parsedText, '').trim();

  // Process duration in the remaining text
  const { subject, duration } = extractDuration(remainingText);

  // Apply duration if found
  if (duration && !endDate) {
    endDate = new Date(startDate.getTime() + duration);
  } else if (!endDate && !duration) {
    // Set default duration to 1 hour
    const defaultDuration = 60 * 60 * 1000; // 1 hour in milliseconds
    endDate = new Date(startDate.getTime() + defaultDuration);
  }

  return {
    subject: subject || 'Untitled Event',
    startDateTime: startDate.toISOString(),
    endDateTime: endDate ? endDate.toISOString() : null
  };
}

function extractDuration(text) {
  const durationRegex = /(?:(?:for|in)\s+)?(\d+(?:\.\d+)?)\s*(hour|hr|minute|min|day)s?/i;
  const match = text.match(durationRegex);

  if (!match) {
    return { subject: text, duration: null };
  }

  const [fullMatch, amount, unit] = match;
  let durationMs;

  switch (unit.toLowerCase()) {
    case 'hour':
    case 'hr':
      durationMs = parseFloat(amount) * 60 * 60 * 1000;
      break;
    case 'minute':
    case 'min':
      durationMs = parseFloat(amount) * 60 * 1000;
      break;
    case 'day':
      durationMs = parseFloat(amount) * 24 * 60 * 60 * 1000;
      break;
    default:
      durationMs = 0;
  }

  const subject = text.replace(fullMatch, '').replace(/\s+/g, ' ').trim();

  return { subject, duration: durationMs };
}

// Example usage and test cases
const testCases = [
  "meet someone tomorrow 2pm for 1 hour",
  "meeting tomorrow 2-3pm",
  "meeting 9/6/2024 2-3pm",
  "meeting 2pm november 11",
  "lunch with John next Tuesday at 12:30pm",
  "team standup every Monday at 9am for 15 minutes",
  "conference call on 15th December from 3pm to 4:30pm",
  "dentist appointment tomorrow at 10am",
  "project deadline on Friday at 5pm",
  "weekly review every Friday 4-5pm",
  "meeting with john tomorrow at 2pm for 1 hour",
  "meeting with no time specified"
];

/*
testCases.forEach(testCase => {
  console.log(`Input: "${testCase}"`);
  console.log(JSON.stringify(parseHumanWrittenCalendar(testCase), null, 2));
  console.log('---');
});
*/

Utils.parseHumanWrittenCalendar = parseHumanWrittenCalendar;
