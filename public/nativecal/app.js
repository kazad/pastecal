// CopyIcon and SettingsIcon already defined above, no need to redeclare

/**
 * Null-safe analytics, as in the main app (public/app.js): runs `fn` against the Analytics
 * module if it loaded and does nothing if it didn't, never throwing into the caller.
 */
function track(fn) {
    try {
        if (typeof Analytics === 'undefined' || !Analytics) return;
        fn(Analytics);
    } catch (err) { /* observational only */ }
}

// ============================================================
// COMPONENT REGISTRY
// ============================================================
// IMPORTANT: All components used in templates must be registered here!
// If you add a new component, add it to this object.
// The key is the kebab-case name used in templates (e.g., <calendar-title>)
// The value is the component object defined above (e.g., CalendarTitle)
// ============================================================
const COMPONENT_REGISTRY = {
    'calendar-title': CalendarTitle,           // Mobile & desktop title component
    'navigation-dropdown': NavigationDropdown, // Recent calendars dropdown
    'custom-tooltip': Tooltip,                 // Tooltip wrapper
    'toast-notification': ToastNotification,   // Toast messages
    'quick-add-button': QuickAddButton,        // Quick Add trigger component (button/FAB)
    'quick-add-dialog': QuickAddDialog,        // Quick Add dialog (parsing & create)
    'native-calendar': NativeCalendar,         // Native Calendar component
    'event-editor': EventEditor,               // Full event editor
    'event-popover': EventPopover,             // Quick info popover
    'quick-create-popover': QuickCreatePopover, // Quick create popover
    'icon': Icon,                              // Generic Icon component
    'copy-icon': CopyIcon,                     // Copy icon SVG
    'settings-icon': SettingsIcon,             // Settings icon SVG
    'help-icon': HelpIcon,                     // Help icon SVG
    'search-icon': SearchIcon,                 // Search icon SVG
    'share-icon': ShareIcon,                   // Share icon SVG
    'notes-icon': NotesIcon,                   // Notes icon SVG
    'chevron-down-icon': ChevronDownIcon,      // Chevron down icon SVG
    'close-icon': CloseIcon                    // Close icon SVG
};

const CAL_BASE = (typeof window !== 'undefined' && window.CAL_BASE) ? window.CAL_BASE : '/';
/** A calendar's page INSIDE this app (/beta/<id> or /nativecal/<id>), so creating or renaming
 *  a calendar keeps beta testers in beta. Share links stay pastecal.com/<id>, the page
 *  everyone else uses. */
const calPath = (id) => (CAL_BASE === '/' ? '' : CAL_BASE.replace(/\/$/, '')) + (id ? CalendarPath.of(id) : '/');
const stripBase = (path) => {
    const base = CAL_BASE.endsWith('/') ? CAL_BASE.slice(0, -1) : CAL_BASE;
    if (base && base !== '/' && path.startsWith(base)) {
        const stripped = path.slice(base.length);
        return stripped.startsWith('/') ? stripped : `/${stripped}`;
    }
    return path;
};

/** @type {import('vue').ComponentOptions} */
const CalendarVueApp = {
    components: COMPONENT_REGISTRY,
    directives: {
        'click-outside': clickOutside
    },
    data() {
        const normalizedPathParts = (() => {
            const path = stripBase(window.location.pathname);
            return path.split('/').filter(Boolean);
        })();

        let urlslug = normalizedPathParts[0];

        if (urlslug && urlslug.match(/^[a-zA-Z0-9_\-]+$/) && urlslug.length < 40) {
            // slug is ok. Kept exactly as typed: "Foo" and "foo" can be two calendars, and the exact one opens first.
        } else {
            // should redirect back to homepage if we have a bad url;
            urlslug = null;
        }

        let id = urlslug ?? Utils.randomID(10);
        let cal = new Calendar(id, "New Calendar", []);

        // Define default colors
        const DEFAULT_COLORS = [
            "#3f51b5", "#e3165b", "#d0442f", "#2e7d32",
            "#ff9800", "#03a9f4", "#757575", "#27282f"
        ];

        // COLORS will be updated based on custom colors if available
        let COLORS = [...DEFAULT_COLORS];

        return {
            isApplyingRemote: false,        // see findAndSubscribe: a server snapshot is not an edit
            remoteAppliedSignature: null,
            isReadOnly: false,
            isLoading: true, // set to false when calendar status is determined
            shareCopied: false,
            lastEditLabel: '',          // "Edited 2d ago" in the header, as in the main app
            lastEditExact: '',
            isExisting: false, // set by callback
            editTitle: false,
            calendar: cal,
            recentCalendars: [],
            syncFusionEvents: [],     // local copy, not synced
            urlslug: urlslug,
            debug: false,

            showRecents: false,
            hoverTimeout: null,
            showHelp: false,
            showNotes: false,
            showShare: false,
            showSearch: false,
            showSettings: false,


            currentViewURL: '',
            updateLinkTimer: null, // re-render share link

            searchQuery: '',
            searchResults: [],
            _pendingViewActivationHandler: null,
            _pendingViewActivationTimeout: null,

            // Settings
            globalSettings: {
                firstDayOfWeek: '0',
                timeFormat: '12',
                defaultView: 'Month',
                customViewDuration: 3,
                customViewUnit: 'Months',
                startHour: '05:00',
                darkMode: 'auto'
            },
            localSettings: {
                typeLabels: Array(COLORS.length).fill().map((_, i) => `Type ${i + 1}`),
                colors: [...DEFAULT_COLORS]
            },

            // Store COLORS as a component property for consistent reference
            COLORS: COLORS,
            DEFAULT_COLORS: DEFAULT_COLORS,
            colorFilters: COLORS.map(() => true), // allow all color types by default

            // Store browser locale for display
            browserLocale: navigator.language || navigator.userLanguage || 'en-US',

            remoteSettingsApplied: false,

            // Read-only slug properties
            showReadOnlySlug: false,
            readOnlySlugInput: '',

            // Rename

            // Creation flow
            showClaimDialog: false,
            userHasEditedSlug: false,

            // Mobile Menu
            showMobileMenu: false,

            // NativeCal Interactions
            showEditor: false,
            editorEvent: null,
            showPopover: false,
            popoverEvent: null,
            popoverEventId: null,
            popoverOccurrence: null,
            confirmDialog: null,
            snackbar: null,             // v2: { text, undo } after a delete or move
            ux2: typeof NcUx !== 'undefined' && NcUx.v2(),
            popoverPosition: { top: 0, left: 0 },
            
            // Quick Create
            showQuickCreate: false,
            quickCreateEvent: null,
            quickCreatePosition: { top: 0, left: 0 },
        }
    },

    computed: {
        /**
         * The event the popover should render, resolved from the LIVE array rather
         * than the snapshot taken when it opened.
         *
         * (Looked up in displayEvents, the form the popover is given: an all-day event is
         * shown at the viewer's local midnight.)
         *
         * Saving an edit replaces calendar.events wholesale, so a held reference
         * still points at the pre-edit object: recolor an event with the popup open
         * and the grid turned green while the popup stayed indigo. Falling back to
         * the snapshot keeps a recurring instance (which is generated, not stored,
         * so it is not in the array by id) working.
         */
        livePopoverEvent() {
            if (!this.popoverEventId) return this.popoverEvent;
            const live = this.displayEvents.find(e => e.id === this.popoverEventId);
            return live || this.popoverEvent;
        },

        // What the grid, popover and editor see. A stored all-day date is the author's
        // local midnight (see Event.allDayDateUTC); shown raw, LA saw Tokyo's Oct 2
        // holiday on Oct 1. An all-day series' UNTIL is a date too and is shown at the
        // viewer's local midnight, which is what the grid's rrule expansion compares by
        // instant (a floating "T235959" UNTIL otherwise added a day east of UTC). Timed
        // events pass through as the same objects, so in-place drags still land on
        // calendar.events as before.
        displayEvents() {
            return this.calendar.events.map(e => e && e.isAllDay
                ? { ...e, ...Event.allDayDisplayRange(e),
                    recurrencerule: Event.allDayRuleToLocal(e.recurrencerule) }
                : e);
        },
        isAutogeneratedId() {
            const id = this.calendar?.id;
            if (!id) return false;
            // Check if ID is 8 characters (names made before Oct 2026) or 10 (since) and contains only chars from the random alphabet (1-9, A-Z excluding I,O)
            // Regex: ^[1-9a-hj-np-z]+$  (case insensitive)
            return /^([1-9a-hj-np-z]{8}|[1-9a-hj-np-z]{10})$/i.test(id);
        },
        hasCustomColors() {
            return this.COLORS.some((color, index) => color !== this.DEFAULT_COLORS[index]);
        },
        // ---- color filter (the main app's isEventVisible / hidden-events banner, for the native grid) ----
        // Persists after the search panel closes, as in the main app; the banner says so.
        hiddenColorSlots() {
            const out = [];
            for (let i = 0; i < this.COLORS.length; i++) if (this.colorFilters[i] === false) out.push(i);
            return out;
        },
        isColorFilterActive() { return this.hiddenColorSlots.length > 0; },
        hiddenEventsMessage() {
            const labels = this.hiddenColorSlots.map(i => (this.localSettings.typeLabels && this.localSettings.typeLabels[i]) || `Type ${i + 1}`);
            return labels.length === 1 ? `${labels[0]} events are hidden.` : 'Some event types are hidden by a filter.';
        },
        calendarAutoViewLabel() {
            // "Auto" means each viewer's personal default.
            const v = this.globalSettings.defaultView || 'Month';
            return v === 'Custom' ? this.personalCustomViewLabel : v;
        },
        // ---- the view the calendar opens on (ported from the nativecal-parity fork's resolvedDefaultView) ----
        // Precedence, as in the main app's applyDefaultView: ?view= (or ?v=) > the calendar's own default
        // (forces every viewer; only for a saved calendar) > the personal default > Month.
        urlParams() { try { return new URLSearchParams(window.location.search); } catch (e) { return new URLSearchParams(); } },
        resolvedInitialView() {
            const fromUrl = this.urlParams.get('view') || this.urlParams.get('v');
            if (fromUrl) return fromUrl;
            const cal = this.calendar && this.calendar.options && this.calendar.options.defaultView;
            if (cal && cal !== 'Auto' && (this.isExisting || this.isReadOnly)) return cal;
            return this.globalSettings.defaultView || 'Month';
        },
        // ?date=YYYY-MM-DD (or ?d=): the day the calendar opens on.
        resolvedInitialDate() { return this.urlParams.get('date') || this.urlParams.get('d') || null; },
        // "N Months" / "N Weeks": ?dur= and ?unit= for this visit, else the calendar's, else personal.
        resolvedCustomDuration() {
            const n = parseInt(this.urlParams.get('dur'), 10);
            if (n > 0) return n;
            const v = String(this.urlParams.get('view') || this.urlParams.get('v') || '').toLowerCase();
            const m = /^(\d+)\s*(week|month)s?$/.exec(v);
            if (m) return parseInt(m[1], 10);
            if (v === 'q' || v === 'quarter') return 3;
            return (this.calendar && this.calendar.options && this.calendar.options.customViewDuration) || this.globalSettings.customViewDuration || 3;
        },
        resolvedCustomUnit() {
            const u = String(this.urlParams.get('unit') || '').toLowerCase();
            if (/^weeks?$/.test(u)) return 'Weeks';
            if (/^months?$/.test(u)) return 'Months';
            const v = String(this.urlParams.get('view') || this.urlParams.get('v') || '').toLowerCase();
            const m = /^\d+\s*(week|month)s?$/.exec(v);
            if (m) return m[1] === 'week' ? 'Weeks' : 'Months';
            if (v === 'q' || v === 'quarter') return 'Months';
            return (this.calendar && this.calendar.options && this.calendar.options.customViewUnit) || this.globalSettings.customViewUnit || 'Months';
        },
        calendarCustomViewLabel() {
            return `${this.calendar.options.customViewDuration || 3} ${this.calendar.options.customViewUnit || 'Months'}`;
        },
        personalCustomViewLabel() {
            return `${this.globalSettings.customViewDuration} ${this.globalSettings.customViewUnit}`;
        },
        isValidEvent() {
            // Placeholder if needed for validation logic moved to computed
            return true;
        },
        displayReadOnlySlug() {
            if (this.calendar?.options?.publicViewId) return this.calendar.options.publicViewId;
            // fallback to URL parsing if calendar data isn't fully loaded or populated yet
                const parts = stripBase(window.location.pathname).split('/').filter(Boolean);
                if (parts[0] === 'view' && parts[1]) return parts[1];
                return '...';
            },
        // Readable intent-based computed properties
        isNewCalendar() {
            // User is on homepage creating a new calendar
            const result = !this.isExisting && !this.isReadOnly;
            console.log('[isNewCalendar]', result, '| isExisting:', this.isExisting, '| isReadOnly:', this.isReadOnly);
            return result;
        },
        hasCalendar() {
            // User is viewing any calendar (owned or read-only)
            return this.isExisting || this.isReadOnly;
        },
        canEdit() {
            // User has edit permissions (defensive boolean coercion)
            return !Boolean(this.isReadOnly);
        },

        // Homepage calendar (no slug and not an existing saved calendar)
        isHomepageCalendar() {
            return !this.urlslug && !this.isExisting;
        }
    },

    mounted() {
        // Dismissal. A popup you cannot get out of is worse than one that never
        // opened: the event popover had only its own X button, so clicking the page
        // or hitting Escape left it stranded over the grid.
        //
        // Escape closes the innermost thing first -- editor, then popover -- so one
        // key backs out of a nested state in the order the user entered it.
        this._onKeydown = (e) => {
            // Cmd/Ctrl+Z: undo this tab's last change (delete, move, save, add), as in the main
            // app -- but not while typing (it still undoes text in an input) or with a dialog open.
            if ((e.metaKey || e.ctrlKey) && !e.shiftKey && typeof e.key === 'string' && e.key.toLowerCase() === 'z') {
                const el = document.activeElement;
                const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
                const dialogOpen = this.showEditor || !!this.confirmDialog || this.showQuickCreate
                    || !!(this.$refs.quickAddDialog && this.$refs.quickAddDialog.dialogVisible);
                if (typing || dialogOpen || !this.canEdit || !this.store().canUndo) return;
                e.preventDefault();
                this.undoLast();
                return;
            }
            // Left/right arrows page the calendar (ported from the nativecal-parity fork, G12) --
            // only with nothing open and focus outside any field.
            if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.metaKey && !e.ctrlKey && !e.altKey) {
                const el = document.activeElement;
                const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
                const open = this.showEditor || this.showPopover || this.showQuickCreate || !!this.confirmDialog || this.isPanelOpen()
                    || !!(this.$refs.quickAddDialog && this.$refs.quickAddDialog.dialogVisible);
                const cal = this.$refs.nativeCal;
                if (typing || open || !cal || typeof cal.step !== 'function') return;
                e.preventDefault();
                cal.step(e.key === 'ArrowLeft' ? -1 : 1);
                return;
            }
            if (!pcKeys.is(e, 'Escape')) return;
            if (this.confirmDialog) { this.confirmDialog = null; return; }
            if (this.showEditor) { this.closeEditor(); return; }
            if (this.showPopover) { this.closePopover(); return; }
            if (this.showQuickCreate) { this.closeQuickCreate?.(); }
        };
        document.addEventListener('keydown', this._onKeydown);

        // Click anywhere outside the popover closes it. Capture phase, because a
        // click on the grid is also a "create an event here" gesture -- seeing it
        // first lets the popover close without swallowing the click.
        this._onDocPointerDown = (e) => {
            // Quick create closes on a click anywhere else (a click on another day opens a
            // new one there, as in Syncfusion).
            if (this.showQuickCreate && !e.target.closest?.('[data-testid="quick-create"]')) this.closeQuickCreate();
            if (!this.showPopover) return;
            if (e.target.closest?.('[data-testid="event-popover"], [data-testid="confirm-dialog"]')) return;
            // Clicking a DIFFERENT event should retarget the popup, not close it --
            // the select-event handler reopens it, and closing here first would make
            // that read as a flicker.
            if (e.target.closest?.('[data-testid^="event-"]')) return;
            this.closePopover();
        };
        document.addEventListener('pointerdown', this._onDocPointerDown, true);

        // Over the write budget (a save loop): stop and say so, and count it.
        CalendarDataService.onSyncPaused = ({ writes }) => {
            this.showToast('Saving paused — reload the page to continue', 'error');
            try { if (window.Analytics) Analytics.jsError('sync_paused', `${writes} writes in a minute`, 'sync'); } catch (e) { /* never rethrow */ }
        };

        // Initialize recents
        this.recentManager = new RecentCalendars();
        this.recentCalendars = this.recentManager.getAll();

        // Ensure calendar.options has proper defaults
        this.ensureCalendarOptionsDefaults();

        // Initialize local settings
        this.initializeLocalSettings();
        // We'll load and apply global settings after scheduleObj is initialized

                // readonly: pastecal.com/view/ID (supports alternative base paths via CAL_BASE)
                let path = stripBase(location.pathname);

                if (path?.startsWith('/view/')) {
                    // Read-only view mode
                    const requestedSlug = path.split('/')[2];
            // Ensure explicit boolean normalization when setting read-only mode
            this.setIsReadOnly(true);

            // Always use lookupCalendar for consistent case-insensitive handling
            (async () => {
                try {
                    console.log('Looking up calendar for /view/ route:', requestedSlug);
                    const result = await CalendarDataService.lookupCalendar(requestedSlug);
                    // Couldn't ask (offline, a server error): not the same as "not found".
                    if (result.error) { this.isLoading = false; this.notifyLoadError('Couldn’t load this calendar. Check your connection and reload the page.'); return; }

                    // A view link named after its own calendar: the name's row is the calendar's (editable wins), and its
                    // view is still served (CloudCalendarService.viewLinkExists).
                    const ownName = result.data.found && !result.data.isReadOnly && await CalendarDataService.viewLinkExists(requestedSlug);
                    if (result.data.found && (result.data.isReadOnly || ownName)) {
                        // Found as read-only - subscribe with the actual slug
                        const actualSlug = result.data.actualSlug;
                        console.log('Found read-only calendar with slug:', actualSlug);

                        CalendarDataService.subscribe_readonly(actualSlug, (c) => {
                            this.calendar.import(c);
                            this.ensureCalendarOptionsDefaults();
                            // Update custom view in schedule with calendar's settings
                            this.updateCustomViewInSchedule();
                            // Re-initialize local settings to load custom colors and labels
                            this.initializeLocalSettings();
                            // Add to recents when calendar loads, but mark as read-only
                            if (c.title) {
                                // A read-only calendar you were linked to is a visit,
                                // not something you created.
                                this.recentManager.add(actualSlug, `${c.title} (View Only)`);
                                this.recentCalendars = this.recentManager.getAll();
                            }

                            if (!this.remoteSettingsApplied) {
                                this.applyGlobalSettingsAfterRemote();
                                this.remoteSettingsApplied = true;
                            }
                            this.isLoading = false;
                        });
                    } else if (result.data.found && !result.data.isReadOnly) {
                        // Found as editable calendar - show message
                        this.isLoading = false;
                        this.notifyLoadError('This calendar exists but is not shared for viewing. Ask the owner to create a read-only link.');
                    } else {
                        // Calendar doesn't exist at all
                        this.isLoading = false;
                        this.notifyLoadError('Calendar not found. Please check the URL and try again.');
                    }
                } catch (error) {
                    console.error('Calendar lookup failed:', error);
                    this.isLoading = false;
                    this.notifyLoadError('Failed to load calendar. Please try again later.');
                }
            })();
        } else if (this.urlslug) {
            // A locked (Pro) calendar can't be edited here: this page has no editor-key or lock handling,
            // so edits would be dropped. Open it in the main app instead, keeping an editor link's #k=.
            if (typeof CloudCalendarService !== 'undefined') {
                CloudCalendarService.onLockState = (s) => {
                    if (!s || !s.locked) return;
                    const hash = /^#k=/.test(location.hash) ? location.hash : '';
                    location.replace(CalendarPath.of(s.id || this.urlslug) + hash);
                };
            }
            // default: pastecal.com/ID
            CalendarDataService.findAndSubscribe(this.urlslug, (c) => {
                if (c) {
                    // Calendar found
                    console.log('[CalendarDataService] Calendar loaded from Firebase');
                    this.isExisting = true;
                    // Applying the server's copy is not an edit: without this the watcher
                    // saved every incoming snapshot back, and each save came back as a new
                    // snapshot -- one open tab re-saved a calendar twice a second for 17
                    // hours (Sep 26). The main app's guard (applyRemoteCalendar), same rule:
                    // skip the write only while the events are exactly as the import left them.
                    this.isApplyingRemote = true;
                    this.calendar.import(c);
                    this.remoteAppliedSignature = JSON.stringify(this.calendar.events || []);
                    this.$nextTick(() => { this.isApplyingRemote = false; });
                    // "Edited N ago" in the header. Deferred: the stamp is written by a
                    // Cloud Function reacting to this same write.
                    clearTimeout(this._editStampTimer);
                    this.loadLastEdit();
                    console.log('[CalendarDataService] Calendar imported, defaultView:', this.calendar?.options?.defaultView);
                    this.ensureCalendarOptionsDefaults();
                    // Update custom view in schedule with calendar's settings
                    this.updateCustomViewInSchedule();
                    // Re-initialize local settings to load custom colors and labels
                    this.initializeLocalSettings();
                    // Add to recents when calendar loads
                    this.recentManager.add(this.calendar.id, this.calendar.title);
                    this.recentCalendars = this.recentManager.getAll();

                    if (!this.remoteSettingsApplied) {
                        this.applyGlobalSettingsAfterRemote();
                        this.remoteSettingsApplied = true;
                    }
                } else {
                    // Calendar doesn't exist
                    this.isExisting = false;
                }
                this.isLoading = false;
            });
        } else {
            // homepage - no remote calendar to load
            this.isExisting = false;
            this.calendar.id = Utils.randomID(10);
            this.isLoading = false;
        }

        // Syncfusion Schedule initialization removed for NativeCal
        /*
        const scheduleObj = window.scheduleObj = new ej.schedule.Schedule();
        ...
        scheduleObj.appendTo('#Schedule');
        */
       
        // Load and apply global settings after scheduleObj is fully initialized
        this.loadGlobalSettings();
        // Only apply settings immediately for homepage; remote calendars will apply after data loads
        if (!this.urlslug) {
            this.applyGlobalSettings();
        }
        this.applyTheme();

        // Apply custom colors CSS if any
        this.updateColorCSS();

        // The write gate refused a removal nobody declared (see CalendarDataService.sync),
        // so the screen is missing events the server still has. Same recovery as the main
        // app: REPLACE the events with the list handed over -- the server's copy plus this
        // write's own additions and edits, minus deletions the user named. Merging it
        // against the baseline would read the dropped rows as deleted-by-us and drop them
        // again. The service re-sends that list itself, so the watcher's echo is a no-op.
        CalendarDataService.onSyncRefused = ({ before, removing, recovered, held, events, code, message }) => {
            // Restore first: the service swallows a throw from here, and a missing toast
            // ref must not cost the user the recovery itself.
            if (Array.isArray(events)) {
                this.calendar.import({ events: JSON.parse(JSON.stringify(events)) });
            }
            if (code) {
                // The server refused the save itself (locked, too big, ...): the edit is gone; say so, and count it.
                this.showToast(code === 'locked' || code === 'paused' ? 'This calendar can’t be edited right now.' : CalendarDataService.refusedSaveMessage(code), 'error');
                try { if (window.Analytics) Analytics.jsError('sync_refused', `${code} ${message || ''}`.trim(), 'sync'); } catch (e) { /* never rethrow */ }
                return;
            }
            // The rows put back, not the net shrink (an addition offsets the count).
            // `held`: the rest of the write was sent and the list restored above; nothing to tell the person.
            try { if (window.Analytics) Analytics.syncRefused({ before, removing, kind: held ? 'held' : 'refused' }); } catch (e) { /* never rethrow */ }
            if (held) return;
            const n = recovered ?? removing;
            this.showToast(`Recovered ${n} event${n === 1 ? '' : 's'} that were about to be lost`, 'error');
        };

        // extended hours button
        document.addEventListener('click', (e) => {
            if (e.target.className == "e-header-cells e-disable-dates") {
                if (!this.calendar.options) this.calendar.options = {};
                this.calendar.options.extended = !this.calendar?.options?.extended;
            }
        });

        // populate sample data for new calendars on homepage
        if (this.isHomepageCalendar && this.calendar.events.length == 0) {
            // Load homepage data from localStorage
            this.loadLocalStorage();

            // If still no events after loading, create default sample event
            if (this.calendar.events.length == 0) {
                var defaultEvent = this.calendar.defaultEvent("Your event here");
                this.calendar.setEvents([defaultEvent]);
            }
            this.updateCalendarView();
        }

        // Global keyboard shortcut for quick-add (Cmd/Ctrl+E)
        this._quickAddShortcutHandler = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'e') {
                // A view-only link has nothing to add to (it drew a phantom event that never saved).
                if (!this.canEdit) return;
                e.preventDefault();
                if (this.$refs && this.$refs.quickAddDialog && typeof this.$refs.quickAddDialog.showDialog === 'function') {
                    this.$refs.quickAddDialog.showDialog();
                }
            }
        };
        window.addEventListener('keydown', this._quickAddShortcutHandler);
    },

    watch: {
        // An editor that closes without a save or delete: the main app's editor_abandoned.
        showEditor(open) {
            if (open) { this._editorCommitted = false; return; }
            if (!this._editorCommitted) track(a => a.editorAbandoned());
        },

        showShare(newValue) {
            if (newValue) {
                this.updateCurrentViewURL();
                this.startUpdateLinkTimer();
            } else {
                this.stopUpdateLinkTimer();
            }
        },

        editTitle(newValue) {
            // Auto-focus the title input when entering edit mode
            if (newValue) {
                this.$nextTick(() => {
                    if (this.$refs.mobileTitleInput) {
                        this.$refs.mobileTitleInput.focus();
                        this.$refs.mobileTitleInput.select();
                    }
                });
            }
        },

        calendar: {
            // sync changes to local storage or firebase
            handler: function (newVal, oldVal) {
                // console.log("Vue:watch:calendar", newVal, oldVal);

                if (this.isApplyingRemote
                    && JSON.stringify(this.calendar.events || []) === this.remoteAppliedSignature) {
                    this.updateCalendarView();
                    return;
                }
                if (!this.isExisting) {
                    this.saveLocalStorage();
                } else {
                    // because calendar.options.notes may be noisy
                    CalendarDataService.debounce_sync(this.calendar);
                }
                this.updateCalendarView();
            },
            deep: true
        },
        'calendar.options.extended'(val) {
            console.log("calendar.options.extended changed (stubbed)", val);
            // NativeCal handles this via props
        },

        // Initialize custom view defaults when Custom is selected
        'globalSettings.defaultView'(newVal) {
            if (newVal === 'Custom') {
                if (this.globalSettings.customViewDuration === undefined) {
                    this.globalSettings.customViewDuration = 3;
                }
                if (this.globalSettings.customViewUnit === undefined) {
                    this.globalSettings.customViewUnit = 'Months';
                }
            }
        },

        'calendar.options.defaultView'(newVal) {
            if (newVal === 'Custom') {
                const hasOptions = !!this.calendar.options;
                const existingOptions = hasOptions ? this.calendar.options : {};
                const normalizedOptions = { ...existingOptions };
                let shouldReplace = !hasOptions;

                if (!('customViewDuration' in normalizedOptions) || normalizedOptions.customViewDuration === undefined) {
                    normalizedOptions.customViewDuration = this.globalSettings.customViewDuration ?? 3;
                    shouldReplace = true;
                }
                if (!('customViewUnit' in normalizedOptions) || normalizedOptions.customViewUnit === undefined) {
                    normalizedOptions.customViewUnit = this.globalSettings.customViewUnit ?? 'Months';
                    shouldReplace = true;
                }

                if (shouldReplace) {
                    this.calendar.options = normalizedOptions;
                }
            }
        },

        colorFilters: {
            handler() { this.updateCalendarView(); },
            deep: true
        },

        // Watch for changes to custom view settings and update schedule
        'globalSettings.customViewDuration'(newVal, oldVal) {
            if (oldVal !== undefined && newVal !== oldVal) {
                this.updateCustomViewInSchedule(true);
            }
        },
        'globalSettings.customViewUnit'(newVal, oldVal) {
            if (oldVal !== undefined && newVal !== oldVal) {
                this.updateCustomViewInSchedule(true);
            }
        },
        'calendar.options.customViewDuration'(newVal, oldVal) {
            if (oldVal !== undefined && newVal !== oldVal) {
                this.updateCustomViewInSchedule(true);
            }
        },
        'calendar.options.customViewUnit'(newVal, oldVal) {
            if (oldVal !== undefined && newVal !== oldVal) {
                this.updateCustomViewInSchedule(true);
            }
        }
    },



    beforeUnmount() {
        document.removeEventListener("keydown", this._onKeydown);
        document.removeEventListener("pointerdown", this._onDocPointerDown, true);
    },

    methods: {
        // ============================================================
        // REGION: Calendar Initialization & Setup
        // ============================================================

        // Ensure calendar.options has proper default values
        ensureCalendarOptionsDefaults() {
            const hasOptions = !!this.calendar.options;
            const existingOptions = hasOptions ? this.calendar.options : {};
            const normalizedOptions = { ...existingOptions };
            let shouldReplace = !hasOptions;

            // Ensure defaultView is null (not undefined) for proper dropdown binding
            if (!Object.prototype.hasOwnProperty.call(normalizedOptions, 'defaultView')) {
                normalizedOptions.defaultView = null;
                shouldReplace = true;
            }
            if (!Object.prototype.hasOwnProperty.call(normalizedOptions, 'customViewDuration') ||
                normalizedOptions.customViewDuration === undefined) {
                const fallbackDuration = this.globalSettings.customViewDuration ?? 3;
                normalizedOptions.customViewDuration = fallbackDuration;
                shouldReplace = true;
            }
            if (!Object.prototype.hasOwnProperty.call(normalizedOptions, 'customViewUnit') ||
                normalizedOptions.customViewUnit === undefined) {
                const fallbackUnit = this.globalSettings.customViewUnit ?? 'Months';
                normalizedOptions.customViewUnit = fallbackUnit;
                shouldReplace = true;
            }

            if (shouldReplace) {
                this.calendar.options = normalizedOptions;
            }
        },

        // ============================================================
        // REGION: View Management & Calendar Display
        // ============================================================

        // Apply default view to schedule (if no URL override)
        applyDefaultView() {
            // The calendar takes its view from :initial-view (resolvedInitialView) and follows it when
            // it changes; this re-applies it on demand (a ?view= link always wins).
            const cal = this.$refs.nativeCal;
            if (cal && typeof cal.setView === 'function') cal.setView(this.resolvedInitialView);
        },

        // Apply theme based on user preference and system settings
        applyTheme() {
            let isDark = false;

            if (this.globalSettings.darkMode === 'auto') {
                // Use system preference
                isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
            } else {
                // Use explicit user preference
                isDark = this.globalSettings.darkMode === 'dark';
            }

            document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
            this.swapSyncfusionTheme(isDark);
        },
        swapSyncfusionTheme(dark) {
            // NativeCal handles theme via CSS variables on documentElement
            console.log('[NativeCal] Theme switched:', dark ? 'dark' : 'light');
        },

        // Validate custom view configuration
        validateCustomView(duration, unit) {
            const maxWeeks = 52;
            const maxMonths = 24;

            if (unit === 'Weeks') {
                return duration >= 1 && duration <= maxWeeks;
            } else if (unit === 'Months') {
                return duration >= 1 && duration <= maxMonths;
            }
            return false;
        },

        // Build custom view configuration for Syncfusion
        buildCustomViewConfig(duration, unit) {
            // Validate inputs
            if (!this.validateCustomView(duration, unit)) {
                console.warn('Invalid custom view configuration, using defaults');
                duration = 3;
                unit = 'Months';
            }

            // Build dynamic display name
            const unitLabel = duration === 1 ? unit.slice(0, -1) : unit; // Singular/plural
            const displayName = `${duration} ${unitLabel}`;

            // Standard interval view
            const baseOption = unit === 'Weeks' ? 'Week' : 'Month';
            return {
                option: baseOption,
                displayName: displayName,
                interval: duration
            };
        },

        // Update the custom view in the schedule when duration/unit changes
        updateCustomViewInSchedule(shouldRefresh = false) {
            // Nothing to rebuild: NativeCalendar reads :custom-duration / :custom-unit
            // (resolvedCustomDuration / resolvedCustomUnit) reactively, label and grid included.
        },

        // Get the actual Syncfusion view name for a given default view setting
        // Converts "Custom" to the actual display name like "3 Months"
        getActualViewName(viewSetting) {
            // Handle null/undefined viewSetting - default to Month
            if (!viewSetting) {
                return 'Month';
            }

            if (viewSetting !== 'Custom') {
                return viewSetting;
            }

            // Fallback: compute it from settings
            const duration = this.calendar?.options?.customViewDuration || this.globalSettings.customViewDuration || 3;
            const unit = this.calendar?.options?.customViewUnit || this.globalSettings.customViewUnit || 'Months';
            const unitLabel = duration === 1 ? unit.slice(0, -1) : unit;
            return `${duration} ${unitLabel}`;
        },

        clearLocalStorage() {
            localStorage.removeItem("calendar");
        },

        resetToDefaults() {
            // Reset to a completely fresh calendar state
            this.calendar.id = Utils.randomID(10);
            this.calendar.title = "New Calendar";
            this.calendar.events = [];
            this.calendar.options = {
                notes: '',
                defaultView: 'week'
            };
            // Add one sample event
            var defaultEvent = this.calendar.defaultEvent("Your event here");
            this.calendar.setEvents([defaultEvent]);
            // Reset local settings to defaults
            this.initializeLocalSettings();
        },

        loadLocalStorage() {
            var c = JSON.parse(localStorage.getItem("calendar"));
            if (c) {
                // Load ALL draft data from localStorage (ID, title, events, settings, colors, notes, etc.)
                this.calendar.import(c);
                // Re-initialize local settings to load custom colors and labels
                this.initializeLocalSettings();
            } else {
                // No localStorage data (fresh start after save, or first visit)
                this.resetToDefaults();
            }
        },

        saveLocalStorage() {
            // Only save to localStorage when on homepage
            // Named calendars should never overwrite homepage data
            if (this.isHomepageCalendar) {
                localStorage.setItem("calendar", JSON.stringify(this.calendar));
            }
        },

        updateCalendarView() {
            // NativeCal: Reactivity is handled by Vue props binding to <native-calendar :events="calendar.events">
            // No manual sync needed.
            console.log('[updateCalendarView] NativeCal: View updated via reactivity');
        },

        // ============================================================
        // REGION: NativeCal Interactions
        // ============================================================
        
        // ============================================================
        // REGION: Calendar interactions -- behaves like the Syncfusion app
        // ============================================================
        //
        // Click a day: quick create ("Add title", MORE DETAILS / SAVE). Double-click, or
        // MORE DETAILS: the full editor. Click an event: the event popup. Edit or delete a
        // repeating event: "Edit Event / Entire Series" or "Delete Event / Entire Series".
        // Deleting anything asks first, as Syncfusion does -- the prototype deleted on one
        // click with no confirmation.
        //
        // An edited occurrence is written exactly as Syncfusion writes it, so the two apps
        // can edit the same calendar: a NEW row with its own id, recurrenceID = the series
        // id, a copy of the series' rule, and recurrenceException = the replaced occurrence;
        // the series gets that same stamp appended to its recurrenceException.

        _popupPosition(jsEvent, width, height) {
            let top, left;
            const r = jsEvent && jsEvent.currentTarget && jsEvent.currentTarget.getBoundingClientRect
                ? jsEvent.currentTarget.getBoundingClientRect() : null;
            if (r && r.width < window.innerWidth * 0.6) { top = r.bottom + 6; left = r.left; }
            else if (jsEvent && jsEvent.clientX) { top = jsEvent.clientY + 10; left = jsEvent.clientX - width / 2; }
            else { top = window.innerHeight / 2 - height / 2; left = window.innerWidth / 2 - width / 2; }
            if (left + width > window.innerWidth - 10) left = window.innerWidth - width - 10;
            if (left < 10) left = 10;
            if (top + height > window.innerHeight - 10) top = Math.max(10, (r ? r.top : top) - height - 6);
            return { top, left };
        },

        handleEventCreate({ start, end, isAllDay, event, full }) {
            if (!this.canEdit) return;
            this.closePopover();
            if (full) {
                this.closeQuickCreate();
                this.editorEvent = { start, end, isAllDay, title: '', type: 1 };
                this.showEditor = true;
                return;
            }
            this.closeEditor();
            this.quickCreateEvent = { start, end, isAllDay };
            this.quickCreatePosition = this._popupPosition(event, 364, 190);
            this.showQuickCreate = true;
        },

        closeQuickCreate() {
            this.showQuickCreate = false;
            this.quickCreateEvent = null;
        },

        handleQuickCreateSave(title) {
            if (!this.quickCreateEvent) return;
            this.handleSaveEvent({
                start: this.quickCreateEvent.start, end: this.quickCreateEvent.end,
                title: title || '(No title)', isAllDay: this.quickCreateEvent.isAllDay, type: 1,
            });
            this.closeQuickCreate();
        },

        handleQuickCreateMoreDetails(title) {
            if (!this.quickCreateEvent) return;
            this.editorEvent = { ...this.quickCreateEvent, title: title || '', type: 1 };
            this.showEditor = true;
            this.closeQuickCreate();
        },

        handleEventClick({ event, occurrence, jsEvent }) {
            this.closeQuickCreate();
            this.closeEditor();
            this.popoverEvent = event;
            this.popoverEventId = event.id;
            this.popoverOccurrence = occurrence || null;
            this.popoverPosition = this._popupPosition(jsEvent, 364, 220);
            this.showPopover = true;
        },

        // A rule too big to expand is drawn once (NativeCalendar), so it is edited and deleted as one event.
        _isSeries(event) { return !!(event && event.recurrencerule && !event.recurrenceID && !EventStore.unsafeRecurrence(event.recurrencerule)); },
        _stamp(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); },

        // Popup / editor -> Edit
        requestEdit(event) {
            const occ = this.popoverOccurrence;
            this.closePopover();
            if (this._isSeries(event) && occ && this.ux2) {
                const at = (extra) => ({ ...event, start: new Date(occ.start).toISOString(), end: new Date(occ.end).toISOString(),
                    _occurrenceStart: new Date(occ.start).toISOString(), ...extra });
                this._scopeDialog('Edit recurring event', [
                    { label: 'This event', testid: 'scope-this', action: () => this.openEditorForEvent(at({ _occurrenceOf: event.id })) },
                    { label: 'This and following events', testid: 'scope-following', action: () => this.openEditorForEvent(at({ _followingOf: event.id })) },
                    { label: 'All events', testid: 'scope-all', action: () => this.openEditorForEvent(event) },
                ]);
                return;
            }
            if (this._isSeries(event) && occ) {
                this.confirmDialog = {
                    title: 'Edit Event', message: 'How would you like to change the appointment in the series?',
                    buttons: [
                        { label: 'EDIT EVENT', primary: true, testid: 'confirm-edit-occurrence',
                          action: () => this.openEditorForEvent({ ...event, start: new Date(occ.start).toISOString(), end: new Date(occ.end).toISOString(),
                              _occurrenceOf: event.id, _occurrenceStart: new Date(occ.start).toISOString() }) },
                        { label: 'ENTIRE SERIES', testid: 'confirm-edit-series', action: () => this.openEditorForEvent(event) },
                    ],
                };
                return;
            }
            this.openEditorForEvent(event);
        },

        // Popup / editor -> Delete (always asks, like Syncfusion)
        requestDelete(eventOrId) {
            const id = typeof eventOrId === 'object' ? eventOrId.id : eventOrId;
            const editing = this.editorEvent;
            const event = (typeof eventOrId === 'object' ? eventOrId : null) || this.calendar.events.find(e => e.id === id) || editing;
            const occStart = (editing && editing._occurrenceStart) || (this.popoverOccurrence && this.popoverOccurrence.start);
            const series = this.calendar.events.find(e => e.id === ((editing && editing._occurrenceOf) || id));
            this.closePopover();
            if (this.ux2) {
                // v2: no "are you sure". Delete now and offer Undo -- faster, and it
                // protects against the mistake a confirm dialog only asks about.
                if (this._isSeries(series) && occStart) {
                    this._scopeDialog('Delete recurring event', [
                        { label: 'This event', testid: 'scope-this', action: () => this.deleteOccurrence(series, occStart) },
                        { label: 'This and following events', testid: 'scope-following', action: () => this.deleteFollowing(series, occStart) },
                        { label: 'All events', testid: 'scope-all', action: () => this.deleteSeries(series) },
                    ], 'Delete');
                } else this.handleDeleteEvent(id);
                return;
            }
            if (this._isSeries(series) && occStart) {
                this.confirmDialog = {
                    title: 'Delete Event', message: 'How would you like to delete the appointment in the series?',
                    buttons: [
                        { label: 'DELETE EVENT', primary: true, testid: 'confirm-delete-occurrence', action: () => this.deleteOccurrence(series, occStart) },
                        { label: 'ENTIRE SERIES', testid: 'confirm-delete-series', action: () => this.deleteSeries(series) },
                    ],
                };
                return;
            }
            this.confirmDialog = {
                title: 'Delete Event', message: 'Are you sure you want to delete this event?',
                buttons: [
                    { label: 'DELETE', primary: true, testid: 'confirm-delete', action: () => this.handleDeleteEvent(id) },
                    { label: 'CANCEL', testid: 'confirm-cancel', action: () => {} },
                ],
            };
        },

        /** v2's recurring prompt: a choice of scope, then OK (Google's wording). */
        _scopeDialog(title, options, ok = 'OK') {
            const dlg = { title, options, choice: 0 };
            dlg.buttons = [
                { label: 'Cancel', testid: 'confirm-cancel', action: () => {} },
                { label: ok, primary: true, testid: 'confirm-ok', action: () => dlg.options[dlg.choice].action() },
            ];
            this.confirmDialog = dlg;
        },

        /**
         * Apply a change to the events. In v2 it can be taken back: the rows it touched are
         * remembered and Undo puts exactly those back, so anything someone else changed in
         * the meantime is kept. Shrinking writes are declared, as the write gate requires.
         */
        // A shrink, named by key as well as counted, so a refused write knows WHICH rows were
        // deleted on purpose (see CalendarDataService.sync). Nothing when the list did not shrink.
        _declareShrink(before, next) {
            if (before.length <= next.length) return;
            const kept = new Set(next.map(e => CalendarDataService._eventKey(e)));
            CalendarDataService.declareIntent(before.length - next.length,
                before.map(e => CalendarDataService._eventKey(e)).filter(k => !kept.has(k)));
        },

        /**
         * The shared EventStore (services/EventStore.js, the one the main app uses) owns the undo
         * stack. Native still writes the list itself; each change records the exact inverse --
         * EventStore.changesBetween(after, before), only the rows it touched -- so undoing it
         * keeps whatever someone else changed in the meantime.
         */
        store() {
            if (!this._eventStore) {
                this._eventStore = new EventStore({
                    getEvents: () => this.calendar.events,
                    commit: (list) => {
                        const next = list.map(e => new Event(e));
                        this._declareShrink(this.calendar.events, next);
                        this.calendar.setEvents(next);
                    },
                    onError: (err, command) => {
                        console.warn('[nativecal] undo failed:', err.code, command && command.type);
                        const sent = EventStore.report(err, command);   // a code, never an event's text
                        track(a => a.jsError('command_failed', sent.message, sent.where));
                        this.showToast(`Couldn't undo that: ${err.title ? `"${err.title}" ` : ''}${err.message.replace(/^\w+: /, '')}`, 'error');
                    },
                });
            }
            return this._eventStore;
        },
        _rememberUndo(before, next, label) {
            if (typeof EventStore === 'undefined') return null;
            const commands = EventStore.changesBetween(next, before);
            if (!commands.length) return null;
            const entry = { inverse: { type: 'batch', commands, label }, label };
            const stack = this.store().undoStack;
            stack.push(entry);
            if (stack.length > 50) stack.shift();
            return entry;
        },
        /** Undo one recorded change (the latest by default); returns its label or null. */
        undoLast(entry) {
            const stack = this.store().undoStack;
            const target = entry || stack[stack.length - 1];
            const i = target ? stack.lastIndexOf(target) : -1;
            if (i === -1) return null;
            stack.splice(i, 1);
            const r = this.store().dispatch(target.inverse, { label: `Undo ${target.label}`, undoable: false });
            if (!r.ok) return null;
            this.showToast(`Undid: ${target.label}`, 'success');
            return target.label;
        },

        /**
         * Apply a change to the events. It can be taken back (Cmd/Ctrl+Z, and in v2 the snackbar's
         * Undo for deletes and moves). Shrinking writes are declared, as the write gate requires.
         */
        _applyEvents(next, undoText, { snackbar = true } = {}) {
            this._editorCommitted = true;
            const before = this.calendar.events;
            this._declareShrink(before, next);
            this.calendar.setEvents(next);
            const entry = this._rememberUndo(before, this.calendar.events, undoText || 'change');
            if (!this.ux2 || !undoText || !snackbar || !entry) return;
            this.showSnackbar(undoText, () => this.undoLast(entry));
        },

        showSnackbar(text, undo) {
            clearTimeout(this._snackTimer);
            this.snackbar = { text, undo };
            this._snackTimer = setTimeout(() => { this.snackbar = null; }, 8000);
        },
        undoSnackbar() {
            const s = this.snackbar; this.snackbar = null; clearTimeout(this._snackTimer);
            if (s && s.undo) s.undo();
        },

        /** Drag / resize from the calendar. */
        onCalendarEdit(shown) {
            // The grid hands back the display list (see displayEvents); store it in stored form.
            const byId = new Map(this.calendar.events.map(e => [e.id, e]));
            const next = shown.map(e => this.toStoredEvent(e, byId.get(e.id)));
            const moved = next.find((e, i) => JSON.stringify(e) !== JSON.stringify(this.calendar.events[i]));
            this._applyEvents(next, moved ? `Moved "${moved.title || '(No title)'}"` : 'Event moved');
        },

        /**
         * "This and following": end the series just before this occurrence (UNTIL, a UTC
         * stamp, as Syncfusion writes it) and, for an edit, start a new series there.
         * A COUNT rule keeps its total: the first part becomes UNTIL, the second gets
         * what is left. Edited copies of the following occurrences go with them.
         * Returns the new events array and the remaining count (or null).
         */
        _cutSeries(series, occStart) {
            const occ = new Date(occStart);
            const parts = String(series.recurrencerule || '').replace(/^RRULE:/i, '').split(';').filter(p => p.includes('='));
            const get = (k) => (parts.find(p => p.startsWith(k + '=')) || '').split('=')[1];
            let remaining = null;
            if (get('COUNT') && window.rrule) {
                const RR = window.rrule.RRule;
                const f = (d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()));
                const s0 = new Date(series.start);
                const rule = new RR({ ...RR.parseString(parts.filter(p => !/^(COUNT|UNTIL)=/.test(p)).join(';')), dtstart: f(s0) });
                const before = rule.between(f(s0), f(new Date(occ.getTime() - 1000)), true).length;
                remaining = Math.max(1, parseInt(get('COUNT'), 10) - before);
            }
            // Syncfusion's own split: UNTIL = the occurrence one day earlier. Syncfusion
            // reads UNTIL as "through the end of that local day", so this ends the old
            // part the day before -- anything later would still include this occurrence.
            const until = this._stamp(new Date(occ.getFullYear(), occ.getMonth(), occ.getDate() - 1, occ.getHours(), occ.getMinutes()));
            const cutRule = parts.filter(p => !/^(COUNT|UNTIL)=/.test(p)).join(';') + `;UNTIL=${until};`;
            const occStamp = this._stamp(occ);
            // Nothing of the series is left before this occurrence: "following" is "all".
            const nothingBefore = occ.getTime() <= new Date(series.start).getTime();
            const events = this.calendar.events
                .filter(e => !(e.recurrenceID === series.id && String(e.recurrenceException || '') >= occStamp))
                .filter(e => !(nothingBefore && (e.id === series.id || e.recurrenceID === series.id)))
                .map(e => e.id === series.id && !e.recurrenceID ? new Event({ ...e, recurrencerule: cutRule }) : e);
            return { events, remaining };
        },

        deleteFollowing(series, occStart) {
            const { events } = this._cutSeries(series, occStart);
            this._applyEvents(events, `Deleted "${series.title || '(No title)'}" from this date on`);
            this.closeEditor();
        },

        runConfirm(button) {
            this.confirmDialog = null;
            try { button.action(); } catch (e) { console.error('[nativecal] action failed', e); }
        },

        openEditorForEvent(event) {
            this.editorEvent = { ...event };
            this.showEditor = true;
            this.closePopover();
        },

        closePopover() {
            this.showPopover = false;
            this.popoverEvent = null;
            this.popoverEventId = null;
            this.popoverOccurrence = null;
        },

        closeEditor() {
            this.showEditor = false;
            this.editorEvent = null;
        },

        // Inverse of displayEvents for one event coming back from the grid or editor.
        // `stored` only counts if it was already all-day: a timed value is not a date.
        // Anything shown unchanged comes back as stored, byte for byte.
        toStoredEvent(shown, stored) {
            if (!shown || !shown.isAllDay) return shown;
            const prev = stored && stored.isAllDay ? stored : null;
            const out = { ...shown, ...Event.allDayStoredRange(shown.start, shown.end, prev) };
            if ('recurrencerule' in shown) {
                out.recurrencerule = Event.allDayRuleFromLocal(shown.recurrencerule,
                    prev ? prev.recurrencerule : undefined);
            }
            return out;
        },

        // The grid emits the whole display list after a drag.
        handleEventsUpdate(shownEvents) {
            const byId = new Map(this.calendar.events.map(e => [e.id, e]));
            this.calendar.setEvents(shownEvents.map(e => this.toStoredEvent(e, byId.get(e.id))));
        },

        handleSaveEvent(eventData) {
            this._editorCommitted = true;
            const events = [...this.calendar.events];
            const { _occurrenceOf, _occurrenceStart, _followingOf, ...data } = eventData;
            // As in the main app, a color (type) counts as used only when it was changed.
            const was = events.find(e => e.id === (_occurrenceOf || _followingOf || data.id) && !e.recurrenceID);
            if (Number(data.type || 1) !== Number((was && was.type) || 1)) track(a => a.featureUsed('event_type', 'popup'));
            // The series this edit belongs to can vanish while the editor is open (deleted in
            // another tab). Never drop the edit: keep it as a new event and say so.
            const orphaned = (asSeries, wasRepeating = true) => {
                events.push(new Event(this.toStoredEvent({ ...data, id: Utils.uuidv4(), recurrenceID: null, recurrenceException: '',
                    recurrencerule: asSeries ? data.recurrencerule : '' }, null)));
                this._applyEvents(events, `Saved "${data.title || '(No title)'}"`, { snackbar: false });
                if (typeof AuthorSignal !== 'undefined') AuthorSignal.touch(this.calendar.id);
                this.closeEditor();
                this.showToast(`${wasRepeating ? 'The repeating event' : 'This event'} was deleted elsewhere, so "${data.title || '(No title)'}" was saved as a ${asSeries ? 'new repeating' : 'separate'} event`, 'info');
            };

            if (_followingOf) {
                const series = events.find(e => e.id === _followingOf && !e.recurrenceID);
                if (!series) return orphaned(true);
                const { events: cut, remaining } = this._cutSeries(series, _occurrenceStart);
                let rule = data.recurrencerule;
                // Unchanged COUNT rule: the new part repeats only what was left.
                const norm = (r) => String(r || '').split(';').filter(p => p.includes('=')).sort().join(';');
                if (remaining !== null && norm(rule) === norm(series.recurrencerule)) rule = rule.replace(/COUNT=\d+/, `COUNT=${remaining}`);
                cut.push(new Event(this.toStoredEvent({ ...data, id: Utils.uuidv4(), recurrencerule: rule, recurrenceException: '' }, null)));
                this._applyEvents(cut, `Saved "${data.title || '(No title)'}"`, { snackbar: false });
                if (typeof AuthorSignal !== 'undefined') AuthorSignal.touch(this.calendar.id);
                this.closeEditor();
                return;
            }
            if (_occurrenceOf) {
                // "Edit Event" on one occurrence: an exception row plus a stamp on the series.
                const i = events.findIndex(e => e.id === _occurrenceOf && !e.recurrenceID);
                if (i === -1) return orphaned(false);
                const series = events[i];
                const stamp = this._stamp(_occurrenceStart);
                const list = String(series.recurrenceException || '').split(',').map(s => s.trim()).filter(Boolean);
                if (!list.includes(stamp)) list.push(stamp);
                events[i] = new Event({ ...series, recurrenceException: list.join(',') });
                events.push(new Event({ ...this.toStoredEvent(data, null), id: Utils.uuidv4(), recurrenceID: series.id,
                    recurrencerule: series.recurrencerule, recurrenceException: stamp }));
            } else if (data.id) {
                const i = events.findIndex(e => e.id === data.id && !e.recurrenceID === !data.recurrenceID);
                if (i !== -1) events[i] = new Event(this.toStoredEvent({ ...events[i], ...data }, events[i]));
                else {
                    // The row was deleted under the open editor (in another tab). Keep the user's
                    // edit, as a new event, and say so rather than bringing it back silently.
                    return orphaned(!!data.recurrencerule, !!data.recurrencerule);
                }
            } else {
                events.push(new Event(this.toStoredEvent(data, null)));
                track(a => a.eventAdded('grid', this.calendar));
            }
            this._applyEvents(events, `${data.id || _occurrenceOf ? 'Saved' : 'Added'} "${data.title || '(No title)'}"`, { snackbar: false });
            if (typeof AuthorSignal !== 'undefined') AuthorSignal.touch(this.calendar.id);
            this.closeEditor();
        },

        deleteOccurrence(series, occStart) {
            const stamp = this._stamp(occStart);
            const events = this.calendar.events.map(e => {
                if (e.id !== series.id || e.recurrenceID) return e;
                const list = String(e.recurrenceException || '').split(',').map(s => s.trim()).filter(Boolean);
                if (!list.includes(stamp)) list.push(stamp);
                return new Event({ ...e, recurrenceException: list.join(',') });
            });
            // An edited copy of this occurrence goes with it.
            const kept = events.filter(e => !(e.recurrenceID === series.id && e.recurrenceException === stamp));
            this._applyEvents(kept, `Deleted "${series.title || '(No title)'}" on ${new Date(occStart).toLocaleDateString([], { month: 'short', day: 'numeric' })}`);
            this.closeEditor();
        },

        deleteSeries(series) {
            const kept = this.calendar.events.filter(e => e.id !== series.id && e.recurrenceID !== series.id);
            this._applyEvents(kept, `Deleted all of "${series.title || '(No title)'}"`);
            this.closeEditor();
        },

        handleDeleteEvent(id) {
            const all = this.calendar.events;
            const gone = all.find(e => e.id === id);
            // Deleting a series takes its edited occurrences (rows whose recurrenceID
            // names it) along; left behind, they would show as stray one-off events.
            const series = all.some(e => e.id === id && !e.recurrenceID);
            const going = (e) => e.id === id
                || (series && e.recurrenceID != null && String(e.recurrenceID) === String(id));
            // _applyEvents declares the removal (count and keys) first: CalendarDataService
            // refuses any write that shrinks the array unless the caller announced it.
            this._applyEvents(all.filter(e => !going(e)), `Deleted "${(gone && gone.title) || '(No title)'}"`);
            this.closePopover();
            this.closeEditor();
        },

        // ============================================================
        // REGION: Calendar CRUD Operations
        // ============================================================

        create() {
            // If user hasn't manually edited the slug, show intervention dialog
            if (!this.userHasEditedSlug) {
                this.showClaimDialog = true;
                // Focus input in dialog on next tick
                this.$nextTick(() => {
                    if (this.$refs.claimInput) {
                        this.$refs.claimInput.focus();
                        this.$refs.claimInput.select();
                    }
                });
                return;
            }

            this.confirmClaim();
        },

        confirmClaim() {
            if (this.calendar.id) {
                // Proceed with creation
                this._performCreate();
                this.showClaimDialog = false;
            }
        },

        _performCreate() {
            let slug = this.calendar.id;
            if (!slug) {
                slug = Utils.randomID(10);
                this.calendar.id = slug;
            }

            // normalize
            slug = SlugManager.newCalendarName(slug);
            this.calendar.id = slug;

            // check for existing
            const problem = SlugManager.nameProblem(slug);
            if (problem) { this.showToast(problem, 'error'); return; }
            CalendarDataService.checkExists(slug, () => {
                this.showToast('That name is already taken. Please choose another.', 'error');
            }, () => {
                // does not exist, proceed
                this.isLoading = true;
                const failed = ({ offline } = {}) => {
                    this.isLoading = false;
                    this.showToast(offline ? 'Not saved: you’re offline. Try again when you’re connected.' : 'Not saved. Try again in a moment.', 'error');
                };
                CalendarDataService.createWithId(slug, this.calendar, () => {
                    // success - clear localStorage so homepage starts fresh next time
                    this.clearLocalStorage();
                    // Record in recents here rather than relying on the post-redirect
                    // load to do it, so a calendar you just made is always in the list.
                    // Flagged `mine` so it's stored durably and never evicted by the
                    // recents cap — this list is the only way back without a login.
                    this.recentManager.add(slug, this.calendar.title, true);
                    this.recentCalendars = this.recentManager.getAll();
                    this.showToast('Calendar created!', 'success');
                    window.location.href = calPath(slug);
                }, { onError: failed });
            }, () => this.showToast('Couldn’t reach pastecal to check that name. Check your connection and try again.', 'error'));
        },

        handleSlugInput() {
            this.userHasEditedSlug = true;
        },

        randomizeId() {
            this.calendar.id = Utils.randomID(10);
            // Reset edited state if they randomize (treat as "auto" again, or maybe not? 
            // Let's keep it as "not edited" so they get the review dialog if they just clicked shuffle
            // Actually, if they clicked shuffle, they interacted. 
            // But let's err on safe side: if they just shuffled but didn't TYPE, show dialog to confirm.
            this.userHasEditedSlug = false;
        },

        setTitle(event) {
            if (event.target.value.trim()) {
                this.editTitle = false;
                this.calendar.title = event.target.value.trim();
            }
        },

        getTypes() {
            // First check if we have custom labels in calendar.options.typeLabels
            if (this.calendar?.options?.typeLabels?.length > 0) {
                return Array(this.COLORS.length).fill().map((_, i) => {
                    let id = i + 1;
                    let title = this.calendar.options.typeLabels[i] || `Type ${id}`;
                    return { text: title, value: id, iconCss: `e-color-${id}` };
                });
            }

            // Fallback to default labels if no custom labels are found
            return Array(this.COLORS.length).fill().map((_, i) => {
                let id = i + 1;
                return { text: `Type ${id}`, value: id, iconCss: `e-color-${id}` };
            });
        },

        updateCurrentViewURL() {
            // TODO: when implementing properly, route through SlugManager.getViewerBaseURL(this.calendar, this.isReadOnly)
            // and append ?date=...&view=... params — see public/app.js updateCurrentViewURL.
            // Do NOT interpolate this.calendar.id directly; that leaks the edit id in read-only mode.
            console.log('[updateCurrentViewURL] NativeCal: Stubbed');
            this.currentViewURL = window.location.href; // Fallback
        },

        // ============================================================
        // REGION: URL Generation & Sharing
        // ============================================================

        // Owner-only — returns null in read-only mode so a forgotten v-if can't leak the edit id.
        getEditableURL() {
            if (this.isReadOnly) return null;
            return window.location.origin + CalendarPath.of(this.calendar.id);
        },

        getEditableICSURL() {
            if (this.isReadOnly) return null;
            return window.location.origin + CalendarPath.feed(CalendarPath.of(this.calendar.id));
        },

        getReadOnlyICSURL() {
            // Use SlugManager for centralized read-only link operations
            return SlugManager.getReadOnlyICSURL(this.calendar);
        },

        createReadOnlyLink() {
            // Use SlugManager for centralized read-only link operations
            return SlugManager.createReadOnlyLink(this.calendar);
        },

        async customizeExistingLink() {
            const name = this.readOnlySlugInput.trim();
            if (!name) return;
            const problem = SlugManager.viewNameProblem(name, SlugManager.getReadOnlySlug(this.calendar), this.calendar.id);
            if (problem) { this.showToast(problem, 'error'); return; }
            try {
                await SlugManager.customizeReadOnlyLink(this.calendar, name);
                this.readOnlySlugInput = '';
                this.showReadOnlySlug = false;
            } catch (e) {
                this.showToast((e && e.userMessage) || SlugManager.linkErrorMessage(e), 'error');
            }
        },

        getReadOnlySlug() {
            // Use SlugManager for centralized read-only link operations
            return SlugManager.getReadOnlySlug(this.calendar) || '';
        },

        getReadOnlyURL() {
            // Use SlugManager for centralized read-only link operations
            return SlugManager.getReadOnlyURL(this.calendar);
        },

        getReadOnlyNotes() {
            // Escaped, then only http(s)/www/email become links (Utils.linkify), then line breaks.
            return Utils.linkify(this.calendar.options?.notes || '', { style: false }).replace(/\n/g, "<br>");
        },

        startUpdateLinkTimer() {
            this.updateLinkTimer = setInterval(() => {
                this.updateCurrentViewURL();
            }, 100);
        },

        stopUpdateLinkTimer() {
            clearInterval(this.updateLinkTimer);
        },

        // Duplicate copyToClipboard removed from here.
        // See copyToClipboard with buttonElement feedback below.

        // ============================================================
        // REGION: Events & Search Management
        // ============================================================

        searchEvents() {
            if (this.searchQuery.trim() !== '') {
                // Case and accents folded ("cafe" finds "Café"), as on the main app.
                const q = Utils.searchFold(this.searchQuery);
                this.searchResults = this.displayEvents.filter(event => Utils.searchFold(event.title).includes(q));

                // sort results by newest first
                this.searchResults.sort((a, b) => new Date(b.start) - new Date(a.start));
            } else {
                this.searchResults = [];
            }
        },

        toggleColorFilter(index) {
            this.colorFilters[index] = !this.colorFilters[index];
        },

        resetColorFilters() {
            this.colorFilters = this.colorFilters.map(() => true);
        },

        getFilteredEventsQuery() {
            let query = new ej.data.Query();

            if (this.showSearch) {
                // Apply color filters from this.colorFilters
                const activeColorTypes = [];
                for (let i = 0; i < this.colorFilters.length; i++) {
                    if (this.colorFilters[i]) {
                        activeColorTypes.push(i + 1); // Event types are 1-based
                    }
                }

                if (activeColorTypes.length > 0 && activeColorTypes.length < this.COLORS.length) {
                    // If some, but not all, colors are selected, build a predicate.
                    let colorPredicate = null;
                    for (const typeId of activeColorTypes) {
                        if (colorPredicate === null) {
                            colorPredicate = new ej.data.Predicate('Type', 'equal', typeId);
                        } else {
                            colorPredicate = colorPredicate.or('Type', 'equal', typeId);
                        }
                    }
                    query = query.where(colorPredicate);
                } else if (activeColorTypes.length === 0 && this.COLORS.length > 0) {
                    // If no colors are selected (and there are colors to select from), filter out all events.
                    // Use a predicate that will never be true. Assuming 'Type' is always positive.
                    query = query.where('Type', 'equal', -1);
                }
                // If all colors are selected (activeColorTypes.length === this.COLORS.length),
                // no 'Type' predicate is added, effectively showing all events (respecting other query parts).
            }

            return query;
        },

        getFilteredEvents() {
            if (!this.showSearch) {
                return this.syncFusionEvents;
            }

            return this.syncFusionEvents;

            return this.syncFusionEvents.filter(event => {
                return true;

                const eventType = parseInt(event.Type || event.type);
                // If eventType is not a valid number, just keep the event.
                if (isNaN(eventType)) return true;
                // If the color filter for the event type is explicitly false, remove it.
                return this.colorFilters[eventType - 1] === true;
            });
        },

        jumpToEvent(event) {
            let startDate = new Date(event.start);
            console.log('[jumpToEvent] NativeCal: Stubbed', startDate);
            // scheduleObj.selectedDate = startDate;
            // scheduleObj.currentView = 'Week';
        },

        toggleRecents() {
            this.showRecents = !this.showRecents;
        },

        closeRecents() {
            this.showRecents = false;
        },

        handleDropdownMouseEnter() {
            // Only handle hover on non-touch devices
            if (!('ontouchstart' in window)) {
                clearTimeout(this.hoverTimeout);
                this.showRecents = true;
            }
        },

        handleDropdownMouseLeave() {
            // Only handle hover on non-touch devices
            if (!('ontouchstart' in window)) {
                this.hoverTimeout = setTimeout(() => {
                    this.showRecents = false;
                }, 300);
            }
        },

        goToHomepage() {
            this.closeRecents();
            window.location.href = calPath('');
        },

        // ============================================================
        // REGION: UI State Management (Panels & Toggles)
        // ============================================================

        isPanelOpen() {
            return this.showNotes || this.showSearch || this.showHelp || this.showShare || this.showSettings;
        },

        toggleHelp() {
            // If help is already open, close it
            if (this.showHelp) {
                this.showHelp = false;
            } else {
                // Close all other panels first
                this.closeAllPanels();
                // Then open help
                this.showHelp = true;
            }
        },

        toggleNotes() {
            if (this.showNotes) {
                // As in the main app: notes count as used when the panel closes with content.
                if ((this.calendar?.options?.notes || '').trim()) track(a => a.featureUsed('notes'));
                this.showNotes = false;
            } else {
                this.closeAllPanels();
                this.showNotes = true;
            }
        },

        toggleSearch() {
            if (this.showSearch) {
                // Filters stay on after the panel closes, as in the main app; the banner says so.
                this.showSearch = false;
            } else {
                this.closeAllPanels();
                this.showSearch = true;
            }
        },

        toggleShare() {
            if (this.showShare) {
                this.showShare = false;
            } else {
                this.closeAllPanels();
                this.showShare = true;
            }
        },

        closeAllPanels() {
            if (this.showHelp) {
                this.toggleHelp();
            }

            if (this.showNotes) {
                this.toggleNotes();
            }

            if (this.showSearch) {
                this.toggleSearch();
            }

            if (this.showShare) {
                this.toggleShare();
            }

            if (this.showSettings) {
                this.toggleSettings();
            }
        },

        togglePin(id) {
            this.recentManager.togglePin(id);
            this.recentCalendars = this.recentManager.getAll();
        },

        removeRecent(id) {
            this.recentManager.remove(id);
            this.recentCalendars = this.recentManager.getAll();
        },

        formatDate(dateString) {
            const options = {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: 'numeric',
                hour12: true
            };
            return new Date(dateString).toLocaleString(undefined, options);
        },

        handleQuickAddEvent(event) {
            const newEvent = new Event({
                title: event.subject,
                start: event.startDateTime,
                end: event.endDateTime,
                isAllDay: !!event.isAllDay
            });
            this._applyEvents([...this.calendar.events, newEvent], `Added "${newEvent.title || '(No title)'}"`, { snackbar: false });
            track(a => a.eventAdded('quick_add', this.calendar));
        },

        shareUrl(url, title) {
            if (navigator.share) {
                navigator.share({
                    title: 'PasteCal Calendar',
                    text: title,
                    url: url
                }).catch(err => {
                    console.log('Error sharing:', err);
                });
            }
        },

        canShare() {
            return !!navigator.share;
        },

        toggleSettings() {
            if (this.showSettings) {
                this.showSettings = false;
            } else {
                this.closeAllPanels();
                this.showSettings = true;

                // One-time import of type labels from notes when settings panel is opened
                this.importTypeLabelsFromNotes();
            }
        },

        // ============================================================
        // REGION: Settings & Preferences Management
        // ============================================================

        // Global Settings methods (device-specific, stored in localStorage)
        loadGlobalSettings() {
            const settings = JSON.parse(localStorage.getItem('pastecal_global_settings'));
            if (settings) {
                this.globalSettings = { ...this.globalSettings, ...settings };

                // Ensure custom view properties exist for backwards compatibility
                if (this.globalSettings.customViewDuration === undefined) {
                    this.globalSettings.customViewDuration = 3;
                }
                if (this.globalSettings.customViewUnit === undefined) {
                    this.globalSettings.customViewUnit = 'Months';
                }
            } else {
                // Auto-import locale settings if no saved settings exist
                this.autoImportLocaleSettings();
            }
        },

        // Auto-import settings from browser locale
        autoImportLocaleSettings() {
            try {
                // Get browser locale 
                const locale = navigator.language || navigator.userLanguage;
                console.log("Detected locale:", locale);

                // Detect 12/24 hour format preference from locale
                const formatter = new Intl.DateTimeFormat(locale, {
                    hour: 'numeric',
                    hour12: undefined // Let the system decide
                });
                const timeFormatSample = formatter.format(new Date(2023, 0, 1, 13, 0, 0));
                // Check if the formatted time contains "AM" or "PM" or their locale equivalents
                const is12Hour = timeFormatSample.match(/am|pm|a\.m\.|p\.m\.|AM|PM|A\.M\.|P\.M\./i) !== null;
                this.globalSettings.timeFormat = is12Hour ? '12' : '24';
                console.log("Detected time format:", is12Hour ? "12-hour" : "24-hour");

                // Detect first day of week - cross-browser compatible approach
                let firstDay = 0; // Default to Sunday (0)

                try {
                    // Try the newer Intl.Locale API first
                    if (typeof Intl !== 'undefined' &&
                        typeof Intl.Locale !== 'undefined' &&
                        typeof Intl.Locale.prototype.getWeekInfo === 'function') {
                        const weekInfo = new Intl.Locale(locale).getWeekInfo();
                        firstDay = weekInfo.firstDay === 7 ? 0 : weekInfo.firstDay; // Convert Sunday (7) to 0
                        console.log("First day detected using Intl.Locale.getWeekInfo");
                    }
                    // Fallback to region-based detection
                    else {
                        // Countries/regions that typically use Monday as first day of week
                        const mondayFirstRegions = ['AD', 'AL', 'AM', 'AT', 'AZ', 'BA', 'BE', 'BG', 'BY', 'CH',
                            'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB', 'GE', 'GR',
                            'HR', 'HU', 'IS', 'IT', 'KG', 'KZ', 'LT', 'LU', 'LV', 'MC',
                            'MD', 'ME', 'MK', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'RS',
                            'RU', 'SE', 'SI', 'SK', 'SM', 'TJ', 'TM', 'TR', 'UA', 'UZ',
                            'VA', 'CN', 'HK', 'JP', 'KP', 'KR', 'MO', 'TW'];

                        // Languages that typically use Monday as first day of week
                        const mondayFirstLanguages = ['ar', 'bg', 'ca', 'cs', 'da', 'de', 'el', 'et', 'eu', 'fa',
                            'fi', 'fr', 'hr', 'hu', 'is', 'it', 'lt', 'lv', 'mk', 'nl',
                            'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'tr', 'uk', 'zh'];

                        // Extract region code and language code
                        let regionCode = '';
                        let languageCode = '';

                        if (locale.includes('-')) {
                            const parts = locale.split('-');
                            languageCode = parts[0].toLowerCase();
                            regionCode = parts[1].toUpperCase();
                        } else {
                            languageCode = locale.toLowerCase();
                        }

                        // Check region first, then fall back to language
                        if (mondayFirstRegions.includes(regionCode)) {
                            firstDay = 1; // Monday
                            console.log("First day detected as Monday based on region:", regionCode);
                        } else if (mondayFirstLanguages.includes(languageCode)) {
                            firstDay = 1; // Monday
                            console.log("First day detected as Monday based on language:", languageCode);
                        } else {
                            console.log("First day defaulting to Sunday (not in Monday lists)");
                        }
                    }
                } catch (e) {
                    console.warn("Error in first day detection:", e);
                    // Keep the default (Sunday) if there's an error
                }

                this.globalSettings.firstDayOfWeek = firstDay.toString();
                console.log("Detected first day of week:", firstDay === 0 ? "Sunday" : "Monday");

                // Add locale detection flag for UI messaging
                this.globalSettings.autoDetectedFromLocale = true;

                // Save the imported settings
                this.saveGlobalSettings();
            } catch (error) {
                console.error("Error auto-importing locale settings:", error);
                // Fallback to defaults if import fails
            }
        },

        saveGlobalSettings() {
            try {
                localStorage.setItem('pastecal_global_settings', JSON.stringify(this.globalSettings));
                track(a => a.featureUsed('settings'));
                console.log('Global settings saved to localStorage');
            } catch (error) {
                console.warn('Failed to save settings to localStorage:', error);
                // Notify user if in private mode
                if (error.name === 'QuotaExceededError' ||
                    error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
                    error.code === 22) {
                    console.warn('Browser may be in private browsing mode');
                } else {
                    console.warn('Unable to save settings', error);
                }
            }
            this.applyGlobalSettings();
            this.applyTheme();
        },

        // settings which are stored in the remote calendar object
        applyGlobalSettingsAfterRemote() {
             console.log('[applyGlobalSettingsAfterRemote] NativeCal: Stubbed');
        },

        applyGlobalSettings() {
            console.log('[applyGlobalSettings] NativeCal: Settings applied via props');
            // Syncfusion specific logic removed.
            // NativeCalendar component reacts to globalSettings prop changes.
        },

        // Calendar-specific Settings methods (stored in calendar.options)
        initializeLocalSettings() {
            // Ensure we have default type labels
            const defaultLabels = Array(this.COLORS.length).fill().map((_, i) => `Type ${i + 1}`);

            if (!this.localSettings.typeLabels || !Array.isArray(this.localSettings.typeLabels)) {
                this.localSettings.typeLabels = [...defaultLabels];
            }

            // If the calendar has typeLabels, use them
            if (this.calendar?.options?.typeLabels?.length > 0) {
                this.localSettings.typeLabels = [...this.calendar.options.typeLabels];
            } else {
                // Try to import from notes
                const imported = this.importTypeLabelsFromNotes();
                if (!imported) {
                    // If import failed or had no labels, use defaults
                    this.localSettings.typeLabels = [...defaultLabels];
                    // Store defaults in calendar.options
                    if (!this.calendar.options) this.calendar.options = {};
                    this.calendar.options.typeLabels = [...defaultLabels];
                }
            }

            // Load custom colors
            this.loadCustomColors();
        },

        updateTypeLabel(typeId, value) {
            const index = typeId - 1;
            if (index >= 0 && index < this.COLORS.length) {
                // Sanitize input: trim whitespace, limit length to 70 chars, ensure non-empty
                let sanitizedValue = value.trim().substring(0, 70);
                if (sanitizedValue === '') {
                    sanitizedValue = `Type ${typeId}`; // Fallback to default if empty
                }

                this.localSettings.typeLabels[index] = sanitizedValue;
                // Store directly in calendar.options and sync
                this.storeTypeLabelsInCalendarOptions();
            }
        },

        updateEventColor(index, color) {
            if (index >= 0 && index < this.COLORS.length) {
                track(a => a.featureUsed('colors'));
                // Update local settings
                this.localSettings.colors[index] = color;

                // Update the component COLORS array
                this.COLORS[index] = color;

                // Store in calendar options and sync
                this.storeColorsInCalendarOptions();

                // Update CSS dynamically
                this.updateColorCSS();
            }
        },

        resetEventColor(index) {
            if (index >= 0 && index < this.COLORS.length) {
                this.localSettings.colors[index] = this.DEFAULT_COLORS[index];
                this.COLORS[index] = this.DEFAULT_COLORS[index];

                this.storeColorsInCalendarOptions();
                this.updateColorCSS();
            }
        },

        resetAllColors() {
            this.localSettings.colors = [...this.DEFAULT_COLORS];
            this.COLORS = [...this.DEFAULT_COLORS];

            this.storeColorsInCalendarOptions();
            this.updateColorCSS();
        },

        storeColorsInCalendarOptions() {
            // Ensure calendar.options exists
            if (!this.calendar.options) {
                this.calendar.options = {};
            }

            // Store custom colors in calendar.options
            this.calendar.options.colors = [...this.localSettings.colors];

            // The calendar watcher will handle syncing to Firebase or localStorage
            // Refresh the schedule to update the UI
            // if (window.scheduleObj) {
            //    scheduleObj.refresh();
            // }
        },

        updateColorCSS() {
            // Remove existing dynamic style if it exists
            const existingStyle = document.getElementById('dynamic-color-styles');
            if (existingStyle) {
                existingStyle.remove();
            }

            // Create new style element
            const style = document.createElement('style');
            style.id = 'dynamic-color-styles';

            let css = '';
            this.COLORS.forEach((color, index) => {
                const num = index + 1;
                css += `.e-color-${num} { background-color: ${color} !important; }\n`;
                css += `.e-color-${num}:hover { background-color: ${color} !important; }\n`;
            });

            style.textContent = css;
            document.head.appendChild(style);
        },

        loadCustomColors() {
            // Load custom colors from calendar options if available
            if (this.calendar.options && this.calendar.options.colors && Array.isArray(this.calendar.options.colors)) {
                // Update local settings with stored colors
                this.localSettings.colors = [...this.calendar.options.colors];

                // Update the component COLORS array
                this.COLORS = [...this.calendar.options.colors];

                // Update CSS to reflect custom colors
                this.updateColorCSS();
            }
        },

        getTypeColor(typeId) {
            typeId = parseInt(typeId);
            return this.COLORS[typeId - 1] || this.COLORS[0];
        },

        storeTypeLabelsInCalendarOptions() {
            // Ensure calendar.options exists
            if (!this.calendar.options) {
                this.calendar.options = {};
            }

            // Store type labels directly in calendar.options
            this.calendar.options.typeLabels = [...this.localSettings.typeLabels];

            // The calendar watcher will handle syncing to Firebase or localStorage
            // Refresh the schedule to update the UI
            // if (window.scheduleObj) {
            //    scheduleObj.refresh();
            // }
        },

        // One-time migration from notes format to calendar.options format
        importTypeLabelsFromNotes() {
            try {
                if (!this.calendar.options) {
                    this.calendar.options = {};
                }

                // Skip if we already have typeLabels in calendar.options
                if (this.calendar?.options?.typeLabels?.length > 0) {
                    this.localSettings.typeLabels = [...this.calendar.options.typeLabels];
                    return true; // Success - already had labels
                }

                const notes = this.calendar?.options?.notes || '';
                const typeRegex = /\b(Type)\s*(\d)\s*[=](.*)\b/ig;
                const matches = [...notes.matchAll(typeRegex)];

                if (matches.length > 0) {
                    // Found type definitions in notes to migrate
                    const labels = Array(this.COLORS.length).fill().map((_, i) => `Type ${i + 1}`);

                    matches.forEach(m => {
                        const index = parseInt(m[2]) - 1;
                        if (index >= 0 && index < this.COLORS.length) {
                            labels[index] = m[3].trim().substring(0, 70);
                        }
                    });

                    // Update localSettings and store in calendar.options
                    this.localSettings.typeLabels = labels;
                    this.calendar.options.typeLabels = [...labels];

                    // Clean up the notes by removing type definitions
                    this.cleanTypeDefinitionsFromNotes(notes, matches);

                    return true; // Success - found and migrated labels
                }

                return false; // No labels found to migrate
            } catch (error) {
                console.error('Error importing type labels from notes:', error);
                return false; // Error occurred
            }
        },

        cleanTypeDefinitionsFromNotes(notes, matches) {
            // Get all the strings to remove
            const stringsToRemove = matches.map(match => match[0]);

            let newNotes = notes;
            // Remove each string and any line breaks around it
            stringsToRemove.forEach(str => {
                // Remove the string with surrounding line breaks
                newNotes = newNotes.replace(new RegExp(str + '\\n?\\n?', 'g'), '');
                newNotes = newNotes.replace(new RegExp('\\n?\\n?' + str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '');
            });

            // Clean up excessive line breaks
            newNotes = newNotes.replace(/\n{3,}/g, '\n\n').trim();

            // Update notes
            this.calendar.options.notes = newNotes;
        },

        /** Header "Edited 2d ago": calendar.lastEditedAt, as the main app reads it. */
        async loadLastEdit() {
            if (!this.calendar?.id) return;
            try {
                // On the calendar itself (CalendarDataService._lastEditedAt); /history_meta once
                // for a calendar not edited since that field existed.
                let at = this.calendar.lastEditedAt || null;
                // Not on the staging copy (preview.pastecal.com): its Firebase would be production's.
                if (!at && !this._lastEditMetaRead && location.hostname !== 'preview.pastecal.com') {
                    this._lastEditMetaRead = true;
                    this._lastEditMeta = (await firebase.database().ref('/history_meta/' + this.calendar.id + '/lastEditedAt').once('value')).val();
                }
                at = at || this._lastEditMeta || null;
                if (!at) { this.lastEditLabel = ''; return; }
                const s = Math.max(0, Math.round((Date.now() - at) / 1000)), m = Math.round(s / 60), h = Math.round(m / 60), d = Math.round(h / 24);
                const ago = s < 60 ? 'just now' : m < 60 ? `${m}m ago` : h < 24 ? `${h}h ago` : d < 7 ? `${d}d ago`
                    : d < 35 ? `${Math.round(d / 7)}w ago` : d < 365 ? `${Math.round(d / 30)}mo ago` : `${Math.round(d / 365)}y ago`;
                this.lastEditLabel = `Edited ${ago}`;
                this.lastEditExact = new Date(at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            } catch (err) { /* the label is a nicety; never break the header over it */ }
        },

        /** The pill copies the VIEW-ONLY link (falling back to the edit link), as in the main app. */
        copyShareLink() {
            const url = this.getReadOnlyURL() || this.getEditableURL();
            if (!url) return;
            navigator.clipboard.writeText(url).then(() => {
                this.shareCopied = true;
                clearTimeout(this._shareCopiedTimer);
                this._shareCopiedTimer = setTimeout(() => { this.shareCopied = false; }, 1600);
            }).catch(() => this.showToast('Could not copy the link', 'error'));
        },

        copyToClipboard(textToCopy, buttonElement) {
            if (!textToCopy) {
                this.showToast('Nothing to copy', 'error');
                return;
            }

            navigator.clipboard.writeText(textToCopy).then(() => {
                const originalContent = buttonElement.innerHTML;
                const checkIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1 text-green-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>`;
                buttonElement.innerHTML = `${checkIcon} Copied!`;
                Utils.announce('Copied to clipboard');   // seen on the button; heard through the page's live region
                buttonElement.classList.remove('bg-blue-500', 'hover:bg-blue-600');
                buttonElement.classList.add('bg-green-500');

                setTimeout(() => {
                    buttonElement.innerHTML = originalContent;
                    buttonElement.classList.remove('bg-green-500');
                    buttonElement.classList.add('bg-blue-500', 'hover:bg-blue-600');
                }, 1500); // Revert after 1.5 seconds

            }).catch(err => {
                console.error('Failed to copy: ', err);
                this.showToast('Failed to copy link', 'error');
            });
        },

        // Normalize boolean-ish values coming from external sources
        normalizeBoolean(val) {
            if (typeof val === 'string') {
                const v = val.trim().toLowerCase();
                if (v === 'true') return true;
                if (v === 'false') return false;
            }
            return Boolean(val);
        },

        // Safely set isReadOnly with normalization
        setIsReadOnly(val) {
            this.isReadOnly = this.normalizeBoolean(val);
        },

        // A view link that cannot be shown: the app's toast (it was a blocking alert()), held long
        // enough to read; the console if the toast is not mounted.
        notifyLoadError(message) {
            const t = this.$refs && this.$refs.toast;
            if (t && typeof t.display === 'function') t.display(message, 'error', { duration: 15000 });
            else console.error('[nativecal]', message);
        },

        showToast(message, type = 'info') {
            this.$refs.toast.display(message, type);
        },
    }
};

const app = Vue.createApp(CalendarVueApp)
    .component('nc-icon', NcIcon)
    .component('quick-add-button', QuickAddButton)
    .component('quick-add-dialog', QuickAddDialog);

window.vm = app.mount('#app');

// Signal to tests that the app has mounted
try {
    document.dispatchEvent(new CustomEvent('app:mounted'));
    window.__appMounted = true;
} catch (e) {
    console.warn('[app] unable to dispatch app:mounted', e);
}

// Sanity guard: verify canEdit exists and matches the inverse of isReadOnly after mount
setTimeout(() => {
    try {
        const vm = window.vm;
        if (!vm) return;
        if (typeof vm.canEdit === 'undefined') {
            console.warn('[sanity] vm.canEdit is undefined — computed block may be overwritten');
        } else if (vm.canEdit !== !Boolean(vm.isReadOnly)) {
            console.warn('[sanity] canEdit mismatch', { isReadOnly: vm.isReadOnly, canEdit: vm.canEdit });
        }
    } catch (e) {
        console.warn('[sanity] error checking app computed properties', e);
    }
}, 250);

// ============================================================
// COMPONENT REGISTRATION VALIDATOR
// ============================================================
// This function validates that all components used in templates are registered
// It will log warnings for any unregistered components found in the DOM
// ============================================================
function validateComponentRegistration() {
    const registeredComponents = Object.keys(COMPONENT_REGISTRY); // registry now includes quick-add-button & quick-add-dialog
    const allElements = document.querySelectorAll('*');
    const customElements = new Set();

    allElements.forEach(el => {
        const tagName = el.tagName.toLowerCase();
        // Check if it's a custom element (contains hyphen and not a standard HTML tag)
        if (tagName.includes('-') && !tagName.startsWith('x-')) {
            customElements.add(tagName);
        }


    });

    const unregistered = Array.from(customElements).filter(
        tag => !registeredComponents.includes(tag)
    );

    if (unregistered.length > 0) {
        console.error('⚠️  UNREGISTERED COMPONENTS DETECTED:');
        console.error('The following components are used in templates but not registered:');
        unregistered.forEach(tag => {
            console.error(`  - <${tag}> (empty/not rendering)`);
        });
        console.error('\nTo fix: Add these components to COMPONENT_REGISTRY in index.html');
    } else {
        console.log('✅ All components properly registered');
    }
}

// Run validation after a short delay to allow Vue to mount
setTimeout(validateComponentRegistration, 1000);
