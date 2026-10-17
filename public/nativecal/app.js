// CopyIcon and SettingsIcon already defined above, no need to redeclare

/**
 * Null-safe analytics. `track(fn)` runs `fn` against the Analytics module if it
 * loaded, and does nothing at all if it didn't.
 *
 * analytics.js is a separate <script>: a CDN hiccup, an ad blocker, or a corrupt
 * response leaves the global undefined, and a bare `Analytics.foo()` call site
 * then throws a ReferenceError that takes the whole calendar down with it. The
 * module promises internally that "a broken sink must not affect a single
 * calendar operation" -- this extends that promise to the module not existing.
 * See test/e2e/analytics-failsafe.spec.js.
 */
function track(fn) {
    try {
        if (typeof Analytics === 'undefined' || !Analytics) return;
        fn(Analytics);
    } catch (err) {
        /* observational only: never surface, never rethrow */
    }
}

// Report uncaught errors and rejected promises.
//
// Until now nothing did. A JS error that broke saving, rendering, or the editor was
// visible only in the user's own devtools, so the app could be failing for a whole
// class of browser and the first signal would be someone filing an issue -- which is
// exactly how #41 was found, months after it started.
//
// Registered at load rather than in mounted(), so an error thrown while the app is
// still starting up is caught too. Only the message and origin are sent; never a
// calendar's contents. Deliberately passive: these listeners do not preventDefault,
// so the browser still logs everything it would have.
(function installErrorReporting() {
    if (typeof window === 'undefined') return;

    const seen = new Set();   // one report per distinct failure, not one per repaint
    // Firebase errors embed database paths, and a path names the calendar: strip the key
    // after any of our roots so a slug never rides along to analytics.
    const scrub = (m) => String(m).replace(
        /\b(calendars(?:_readonly)?|history(?:_meta)?|slug_mappings|calendar_authors)([./])[^\s.\/'"]+/g, '$1$2<id>');
    const report = (kind, message, where) => {
        try {
            message = scrub(message);
            const key = kind + '|' + message + '|' + where;
            if (seen.has(key)) return;
            if (seen.size > 20) return;   // a storm is one signal, not a thousand hits
            seen.add(key);
            track(a => a.jsError(kind, message, where));
        } catch (err) { /* reporting must never become the failure */ }
    };

    window.addEventListener('error', (e) => {
        const where = e.filename
            ? `${String(e.filename).split('/').pop()}:${e.lineno || 0}`
            : 'unknown';
        report('error', (e.error && e.error.message) || e.message, where);
    });

    window.addEventListener('unhandledrejection', (e) => {
        const r = e.reason;
        report('unhandledrejection', (r && (r.message || r.code)) || String(r), 'promise');
    });
})();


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
const calPath = (id) => (CAL_BASE === '/' ? '' : CAL_BASE.replace(/\/$/, '')) + '/' + (id || '');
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
            // slug is ok, normalize for consistent lookup
            urlslug = SlugManager.normalizeSlug(urlslug);
        } else {
            // should redirect back to homepage if we have a bad url;
            urlslug = null;
        }

        let id = urlslug ?? Utils.randomID(8);
        let cal = new Calendar(id, "New Calendar", []);

        // Define default colors
        const DEFAULT_COLORS = [
            "#3f51b5", "#e3165b", "#ff6652", "#4caf50",
            "#ff9800", "#03a9f4", "#9e9e9e", "#27282f"
        ];

        // Colors offered for categories 9-16, in order. Picked to stay distinguishable
        // from the first eight and from each other at event-pill size -- a random color
        // for a new category would sooner or later land next to one already in use, and
        // two events the same color is exactly the problem categories exist to solve.
        // Chosen greedily to maximise the smallest perceptual gap against the first
        // eight AND each other -- an eyeballed set put #13 crimson 22 units from #2
        // crimson, close enough that two categories looked like one, which defeats the
        // point of having them. The worst pair here is 130 apart.
        // #11 is #00836f, not #00897b: text on #00897b was 4.3:1, under the 4.5:1 minimum.
        const EXTRA_COLORS = [
            "#827717", "#c0ca33", "#00836f", "#8e24aa",
            "#880e4f", "#bf360c", "#455a64", "#00bfa5"
        ];

        // Past sixteen the swatches stop being tellable apart at the size an event
        // renders, so the picker becomes the problem the categories were meant to fix.
        const MAX_COLORS = 16;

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
                darkMode: 'auto',
                dateFormat: 'auto' // 'auto' | 'us' | 'iso' | 'eu' -- see resolveDateFormat()
            },
            localSettings: {
                typeLabels: Array(COLORS.length).fill().map((_, i) => `Type ${i + 1}`),
                colors: [...DEFAULT_COLORS]
            },

            // Store COLORS as a component property for consistent reference
            COLORS: COLORS,
            DEFAULT_COLORS: DEFAULT_COLORS,
            EXTRA_COLORS: EXTRA_COLORS,
            MAX_COLORS: MAX_COLORS,
            colorFilters: COLORS.map(() => true), // allow all color types by default
            undoEntries: [],            // changes this calendar can undo (read from /history)
            showRecentChanges: false,   // the recent-changes dialog
            lastEditedAt: null,         // server ms of the last real edit (/history_meta)
            serverTimeOffset: 0,        // server clock minus ours
            customViewOverride: null,   // a ?v=q / ?v=12w / ?v=custom link's view, for this visit only
            lastSeenAt: null,     // when this browser last opened THIS calendar (before this visit)
            visibleRange: null,   // { start, end } ms of the dates the grid shows, reported by NativeCalendar

            // Store browser locale for display
            browserLocale: navigator.language || navigator.userLanguage || 'en-US',

            remoteSettingsApplied: false,

            // Read-only slug properties
            showReadOnlySlug: false,
            readOnlySlugInput: '',

            // Rename
            newCalendarId: '',

            // Creation flow
            showWelcome: false,
            showClaimDialog: false,
            slugTaken: null,   // { slug, options: [free alternatives] } after a claim hits a taken name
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
            return this.calendar.events.filter(e => this.isEventVisible(e)).map(e => e && e.isAllDay
                ? { ...e, ...Event.allDayDisplayRange(e),
                    recurrencerule: Event.allDayRuleToLocal(e.recurrencerule) }
                : e);
        },
        changesByDay() {
            const dayKey = (ms) => {
                const d = new Date(ms);
                return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
            };
            const startOfDay = (ms) => {
                const d = new Date(ms);
                d.setHours(0, 0, 0, 0);
                return d.getTime();
            };
            const today = startOfDay(Date.now());
            const label = (ms) => {
                const days = Math.round((today - startOfDay(ms)) / 86400000);
                if (days <= 0) return 'Today';
                if (days === 1) return 'Yesterday';
                if (days < 7) return new Date(ms).toLocaleDateString(undefined, { weekday: 'long' });
                return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            };

            const groups = [];
            for (const entry of this.undoEntries) {   // already newest-first
                const key = dayKey(entry.savedAt);
                let g = groups[groups.length - 1];
                if (!g || g.key !== key) {
                    g = { key, label: label(entry.savedAt), entries: [], unseen: 0 };
                    groups.push(g);
                }
                // A change is "new to you" only if it landed after your last visit AND
                // you have visited before -- on a first visit the whole history is new,
                // and flagging all of it says nothing.
                if (this.lastSeenAt && entry.savedAt > this.lastSeenAt) g.unseen += 1;
                g.entries.push(entry);
            }
            return groups;
        },

        /** How many changes landed since this browser last opened the calendar. */
        unseenChangeCount() {
            if (!this.lastSeenAt) return 0;
            return this.undoEntries.filter(e => e.savedAt > this.lastSeenAt).length;
        },

        // The configurable fourth view: the calendar's setting, else yours, else 3 Months.
        customViewSpec() {
            if (this.customViewOverride) return this.customViewOverride;
            const duration = this.calendar?.options?.customViewDuration || this.globalSettings.customViewDuration || 3;
            const unit = this.calendar?.options?.customViewUnit || this.globalSettings.customViewUnit || 'Months';
            return this.validateCustomView(duration, unit) ? { duration, unit } : { duration: 3, unit: 'Months' };
        },
        // "N events are hidden" banner (issue #41): the color filter outlives the search panel,
        // so whenever any color is off the grid says so, where the user is already looking.
        isColorFilterActive() {
            return this.colorFilters.slice(0, this.COLORS.length).some(on => on === false);
        },

        hiddenEventsMessage() {
            const hiddenLabels = [];
            for (let i = 0; i < this.COLORS.length; i++) {
                if (this.colorFilters[i] === false) hiddenLabels.push(this.typeLabelFor(i));
            }
            const n = this.hiddenEventCount;
            const named = hiddenLabels.length === 1 ? hiddenLabels[0] : null;
            if (n > 0) {
                return named
                    ? `${n} ${named} ${n === 1 ? 'event is' : 'events are'} hidden.`
                    : `${n} ${n === 1 ? 'event is' : 'events are'} hidden by a filter.`;
            }
            return named
                ? `${named} events are hidden — none in this view.`
                : 'Some event types are hidden — none in this view.';
        },

        // Hidden events that actually put something in the dates on screen. A repeating event
        // is one stored row but many occurrences, so the grid's own expansion decides.
        hiddenEventCount() {
            const range = this.visibleRange;
            return this.calendar.events.filter(e => {
                if (!e || this.isEventVisible(e)) return false;
                if (!range) return true;
                const shown = e.isAllDay ? { ...e, ...Event.allDayDisplayRange(e), recurrencerule: Event.allDayRuleToLocal(e.recurrencerule) } : e;
                return NativeCalendar.occurrencesBetween([shown], new Date(range.start), new Date(range.end)).length > 0;
            }).length;
        },
        isAutogeneratedId() {
            const id = this.calendar?.id;
            if (!id) return false;
            // Check if ID is exactly 8 characters and contains only chars from the random alphabet (1-9, A-Z excluding I,O)
            // Regex: ^[1-9a-hj-np-z]+$  (case insensitive)
            return /^[1-9a-hj-np-z]{8}$/i.test(id);
        },
        hasCustomColors() {
            return this.COLORS.some((color, index) => color !== this.DEFAULT_COLORS[index]);
        },
        calendarAutoViewLabel() {
            return 'Month'; // Could be dynamic based on screen size etc.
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
            if (e.key !== 'Escape') return;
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
            track(a => a.jsError('sync_paused', `${writes} writes in a minute`, 'sync'));
        };
        // How often real editing collides, and every write's shape: the only visibility into
        // whether the merge is settling or thrashing (same counters as the main app).
        CalendarDataService.onSyncMerged = (counts) => { track(a => a.syncMerged(counts)); };
        CalendarDataService.onSyncShape = (shape) => { track(a => a.syncShape(shape)); };

        // Undo bookkeeping, deliberately non-reactive: what this session already undid, so the
        // /history fallback of a later Cmd+Z does not re-apply it (or undo the undo).
        this._handledUndo = [];
        this._undoneHistoryKeys = new Set();

        // Cmd/Ctrl+Z is the reflex when something disappears. Ignored while typing (it still means
        // "undo my text") and while a dialog is open (an undo under an open editor changes the event
        // it is about to save).
        this._undoShortcutHandler = (e) => {
            const isZ = typeof e.key === 'string' && e.key.toLowerCase() === 'z';
            if (!((e.metaKey || e.ctrlKey) && isZ) || e.shiftKey) return;
            const el = document.activeElement;
            const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
            const dialogOpen = this.showEditor || this.confirmDialog || this.showRecentChanges || this.showClaimDialog
                || this.showQuickCreate || !!document.querySelector('.pc-modal');
            if (dialogOpen || typing) return;
            if (!this.isExisting && !this.store().canUndo) return;
            e.preventDefault();
            // This visit's last change is known exactly; undo it directly. Otherwise fall back to
            // server history (after a reload, or for a change made in another browser).
            if (this.store().canUndo && this.undoLastLocal()) return;
            this.undoLastChange();
        };
        window.addEventListener('keydown', this._undoShortcutHandler);

        // Same save-safety nets as the main app. An event the write path had to drop, or a
        // write that did not commit, is said out loud instead of left looking saved.
        CalendarDataService.onIncompleteEvents = (dropped) => {
            const named = dropped.map(e => e && e.title).filter(Boolean);
            const what = named.length === 1 ? `"${named[0]}"`
                : `${dropped.length} event${dropped.length === 1 ? '' : 's'}`;
            this.showToast(`${what} needs a start and end time — not saved`, 'error');
            track(a => a.eventsDropped(dropped.length, 'incomplete'));
        };
        CalendarDataService.onSyncFailed = () => {
            this.showToast('Could not save — check your connection', 'error');
            track(a => a.jsError('sync_failed', 'transaction did not commit', 'sync'));
        };
        // Send any pending debounced write before the page goes away (navigation, close, or a
        // backgrounded mobile tab, where the process is most likely to be killed first).
        window.addEventListener('pagehide', () => CalendarDataService.flush());
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') CalendarDataService.flush();
        });
        // 'auto' theme follows the OS while the page is open.
        if (window.matchMedia) {
            const mql = window.matchMedia('(prefers-color-scheme: dark)');
            const onSystemThemeChange = () => { if (this.globalSettings.darkMode === 'auto') this.applyTheme(); };
            mql.addEventListener ? mql.addEventListener('change', onSystemThemeChange) : mql.addListener(onSystemThemeChange);
        }
        // Escape closes the open header panel / claim dialog, as in the main app.
        this._onPanelEscape = (e) => {
            if (e.key !== 'Escape') return;
            if (this.showRecentChanges) { this.showRecentChanges = false; return; }
            if (this.showClaimDialog) { this.showClaimDialog = false; return; }
            if (this.confirmDialog || this.showEditor || this.showPopover || this.showQuickCreate) return;   // those close first (_onKeydown)
            if (this.showSettings) { this.showSettings = false; return; }
            if (this.showSearch) { this.showSearch = false; return; }
            if (this.showShare) { this.showShare = false; return; }
            if (this.showHelp) { this.showHelp = false; }
        };
        window.addEventListener('keydown', this._onPanelEscape);

        // Initialize recents
        this.recentManager = new RecentCalendars();
        this.recentCalendars = this.recentManager.getAll();

        // Decide on the first-run welcome here, before this visit gets recorded into recents --
        // otherwise every new visitor looks like a returning one.
        this.maybeShowWelcome();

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

                    if (result.data.found && result.data.isReadOnly) {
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
                        alert('This calendar exists but is not shared for viewing. Ask the owner to create a read-only link.');
                    } else {
                        // Calendar doesn't exist at all
                        this.isLoading = false;
                        alert('Calendar not found. Please check the URL and try again.');
                    }
                } catch (error) {
                    console.error('Calendar lookup failed:', error);
                    this.isLoading = false;
                    alert('Failed to load calendar. Please try again later.');
                }
            })();
        } else if (this.urlslug) {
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
                    this.watchLastEdited(this.calendar.id);
                    this.loadLastEdit();   // seed from the calendar's own stamp until the listener answers
                    console.log('[CalendarDataService] Calendar imported, defaultView:', this.calendar?.options?.defaultView);
                    this.ensureCalendarOptionsDefaults();
                    // Update custom view in schedule with calendar's settings
                    this.updateCustomViewInSchedule();
                    // Re-initialize local settings to load custom colors and labels
                    this.initializeLocalSettings();
                    // Add to recents when calendar loads. This callback is a live subscription (it
                    // re-fires on every remote edit), so a visit is counted once per page load and
                    // later fires only refresh the title; add() bumps visitCount.
                    const firstLoad = !this.visitCounted;
                    this.visitCounted = true;
                    if (firstLoad) {
                        // The PREVIOUS visit, read before add() overwrites it: where this reader left off.
                        const prior = this.recentManager.getAll().find(item => item.id === this.calendar.id);
                        this.lastSeenAt = prior?.lastVisited ? new Date(prior.lastVisited).getTime() : null;
                        this.recentManager.add(this.calendar.id, this.calendar.title);
                    } else {
                        this.recentManager.touchTitle(this.calendar.id, this.calendar.title);
                    }
                    this.recentCalendars = this.recentManager.getAll();
                    if (firstLoad) {
                        const visited = this.recentManager.getAll().find(item => item.id === this.calendar.id);
                        if (visited && visited.visitCount > 1) track(a => a.calendarReturned(this.calendar, visited.visitCount));
                        track(a => a.calendarsOwned(this.recentManager.getMine().length));
                    }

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
            this.calendar.id = Utils.randomID(8);
            this.isLoading = false;
            // The claim bar is on screen with a generated name in it: the denominator for the
            // naming question (everyone who was offered a name to change).
            track(a => a.slugPromptShown('homepage_bar', this.calendar));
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
        CalendarDataService.onSyncRefused = ({ before, removing, recovered, events, code, message }) => {
            if (code) {
                // The server's rules refused the update itself (not our removal gate).
                this.showToast(`Server refused update: ${message || code}`, 'error');
                track(a => a.syncRefused({ before, removing: 0, code, message }));
                return;
            }
            // Restore first: the service swallows a throw from here, and a missing toast
            // ref must not cost the user the recovery itself.
            if (Array.isArray(events)) {
                this.calendar.import({ events: JSON.parse(JSON.stringify(events)) });
            }
            // The rows put back, not the net shrink (an addition offsets the count).
            const n = recovered ?? removing;
            this.showToast(`Recovered ${n} event${n === 1 ? '' : 's'} that were about to be lost`, 'error');
            track(a => a.syncRefused({ before, removing, code: 'undeclared_removal' }));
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
                var defaultEvent = this.calendar.defaultEvent("Sample event");
                this.calendar.setEvents([defaultEvent]);
            }
            this.updateCalendarView();
        }

        // Global keyboard shortcut for quick-add (Cmd/Ctrl+E)
        this._quickAddShortcutHandler = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'e') {
                e.preventDefault();
                if (this.$refs && this.$refs.quickAddDialog && typeof this.$refs.quickAddDialog.showDialog === 'function') {
                    this.$refs.quickAddDialog.showDialog();
                }
            }
        };
        window.addEventListener('keydown', this._quickAddShortcutHandler);
    },

    watch: {
        // Move focus into the Recent changes dialog when it opens and give it back to
        // whatever opened it on close, so keyboard and screen-reader users are not left
        // stranded on the page behind a modal.
        showRecentChanges(open) {
            if (open) {
                this._recentChangesOpener = document.activeElement;
                this.$nextTick(() => {
                    const panel = this.$refs.recentChangesPanel;
                    if (panel) panel.focus();
                });
            } else {
                const opener = this._recentChangesOpener;
                this._recentChangesOpener = null;
                if (opener && document.contains(opener) && typeof opener.focus === 'function') {
                    opener.focus();
                }
            }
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
                    this.saveLocalBackup();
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
        this.unwatchLastEdited();
        window.removeEventListener('keydown', this._undoShortcutHandler);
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
        // The grid's view names are Day, Week, Month, 3 Months, Year, Agenda. A custom
        // duration/unit (Settings) is not drawn yet, so any custom view opens as 3 Months.
        nativeViewName(name) {
            if (['Day', 'Week', 'Month', 'Year', 'Agenda'].includes(name)) return name;
            // Exact names only, as in the main app: an unknown value (the lowercase 'week' a fresh
            // homepage calendar stores) leaves the grid on its opening view.
            return /^\d+ (Month|Week)s?$/.test(String(name)) ? String(name) : null;
        },

        // ?v= / ?view= and ?d= / ?date= (the "Current view" links the Share panel hands out).
        // Returns true when the URL chose a view.
        applyUrlView() {
            const cal = this.$refs.cal;
            const q = new URLSearchParams(window.location.search);
            const v = (q.get('v') || q.get('view') || '').toLowerCase();
            const names = { d: 'Day', day: 'Day', w: 'Week', week: 'Week', m: 'Month', month: 'Month', y: 'Year', year: 'Year', a: 'Agenda', agenda: 'Agenda' };
            let view = names[v] || null;
            // The configurable view: ?v=q (3 Months), ?v=12w (12 Weeks) or ?v=custom&dur=6&unit=months, for this visit only.
            let custom = null;
            if (v === 'q' || v === 'quarter') custom = { duration: 3, unit: 'Months' };
            else if (v === '12w' || v === '12weeks') custom = { duration: 12, unit: 'Weeks' };
            else if (v === 'c' || v === 'custom') {
                const dur = parseInt(q.get('dur') || q.get('duration'), 10);
                const unitRaw = q.get('unit') || '';
                const unit = unitRaw ? unitRaw.charAt(0).toUpperCase() + unitRaw.slice(1).toLowerCase() : '';
                custom = dur && unit && this.validateCustomView(dur, unit) ? { duration: dur, unit } : this.customViewSpec;
            }
            if (custom) {
                this.customViewOverride = custom;
                view = `${custom.duration} ${custom.duration === 1 ? custom.unit.slice(0, -1) : custom.unit}`;
            }
            let d = null;
            try { d = Utils.parseDate(q.get('d') || q.get('date')); } catch (e) { d = null; }
            if (!cal || (!view && !d)) return false;
            // The custom view's name changes with its configuration: let the grid see the new one first.
            this.$nextTick(() => cal.goTo(view, d));
            return !!view;
        },

        applyDefaultView() {
            const cal = this.$refs.cal;
            if (!cal) return;
            if (this.applyUrlView()) return;
            if (/[?&](view|v)=/.test(window.location.search)) return;
            cal.goTo(this.nativeViewName(this.getActualViewName(
                this.calendar?.options?.defaultView || this.globalSettings.defaultView || 'Month')));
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
             console.log('[updateCustomViewInSchedule] NativeCal: Stubbed');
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
            // Blocked storage must not stop the claim from finishing (it would leave the
            // page on the spinner, before the redirect).
            try { localStorage.removeItem("calendar"); } catch (e) { /* blocked */ }
        },

        resetToDefaults() {
            // Reset to a completely fresh calendar state
            this.calendar.id = Utils.randomID(8);
            this.calendar.title = "New Calendar";
            this.calendar.events = [];
            this.calendar.options = {
                notes: '',
                defaultView: 'week'
            };
            // Add one sample event
            var defaultEvent = this.calendar.defaultEvent("Sample event");
            this.calendar.setEvents([defaultEvent]);
            // Reset local settings to defaults
            this.initializeLocalSettings();
        },

        loadLocalStorage() {
            var c = null;
            try {
                c = JSON.parse(localStorage.getItem("calendar"));
            } catch (e) {
                // Blocked or corrupt storage must not stop the calendar opening (main app, 656f1b6).
                console.warn('Ignoring unreadable saved draft:', e && e.message);
            }
            if (c && typeof c === 'object' && !Array.isArray(c)) {
                // Load ALL draft data from localStorage (ID, title, events, settings, colors, notes, etc.)
                this.calendar.import(c);
                // Keep the draft's events and settings but not its URL name: a name typed on an
                // earlier visit (maybe taken, maybe abandoned) should not come back as the suggestion.
                this.calendar.id = Utils.randomID(8);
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
                try { localStorage.setItem("calendar", JSON.stringify(this.calendar)); } catch (e) { /* blocked or full */ }
            }
        },

        // A per-browser copy of the last good state of a NAMED calendar. Until now a
        // named calendar had no local copy at all -- saveLocalStorage() is homepage-only
        // -- so an edit that never reached the server (offline, closed tab, or the Sept
        // 2026 save bug) existed nowhere once the tab was gone.
        //
        // This is a net for the person who did the editing, not a guarantee: it is
        // per-device, cleared with site data, and can be stale if someone else edited
        // since. It is never auto-applied; the server-side /history node is the durable
        // record. Kept for the last three calendars visited so it stays bounded.
        //
        // Never overwrites a copy that has events with one that has none: the failure this
        // exists for is precisely "the events just vanished", and recording that state
        // would destroy the one copy worth keeping.
        saveLocalBackup() {
            if (!this.calendar || !this.calendar.id || !this.isExisting) return;
            try {
                const key = 'pastecal_backup_' + this.calendar.id;
                const events = this.calendar.events || [];
                if (events.length === 0) {
                    const existing = JSON.parse(localStorage.getItem(key) || 'null');
                    if (existing && existing.events && existing.events.length > 0) return;
                }
                localStorage.setItem(key, JSON.stringify({
                    savedAt: Date.now(),
                    id: this.calendar.id,
                    title: this.calendar.title,
                    options: this.calendar.options,
                    events,
                }));
                const index = JSON.parse(localStorage.getItem('pastecal_backup_index') || '[]')
                    .filter(k => k !== key);
                index.push(key);
                while (index.length > 3) localStorage.removeItem(index.shift());
                localStorage.setItem('pastecal_backup_index', JSON.stringify(index));
            } catch (e) {
                // Quota or private mode. The server is the store; this is only a net.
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
            // A long description widens the popup (480px), as in the main app: narrow columns make a multi-paragraph note cramped.
            this.popoverPosition = this._popupPosition(jsEvent, (event.description || '').length > 140 ? 480 : 364, 220);
            this.showPopover = true;
        },

        _isSeries(event) { return !!(event && event.recurrencerule && !event.recurrenceID); },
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

        _applyEvents(next, undoText) {
            this.editorSaved = true;
            const label = String(undoText || 'Edited events');
            const r = this._commitList(next, label);
            // Deletes can be taken back in both looks (the main app toasts "Deleted ... Undo"); a move only in v2.
            if (!r.ok || !undoText || (!this.ux2 && !/^Deleted/.test(undoText))) return;
            this.showSnackbar(undoText, () => this.undoLastLocal());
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

        /**
         * Drag / resize of ONE occurrence of a repeating event: an exception row at the new time plus a
         * stamp on the series, exactly what "Edit Event" on that occurrence writes.
         */
        onOccurrenceEdit({ series, occurrenceStart, start, end }) {
            const stored = this.calendar.events.find(e => e.id === series.id && !e.recurrenceID);
            if (!stored) return;
            const stamp = this._stamp(occurrenceStart);
            const list = String(stored.recurrenceException || '').split(',').map(s => s.trim()).filter(Boolean);
            if (!list.includes(stamp)) list.push(stamp);
            const events = this.calendar.events.map(e => e === stored ? new Event({ ...e, recurrenceException: list.join(',') }) : e);
            events.push(new Event({
                ...this.toStoredEvent({ title: stored.title, description: stored.description, type: stored.type, isAllDay: stored.isAllDay, start, end }, null),
                id: Utils.uuidv4(), recurrenceID: stored.id, recurrencerule: stored.recurrencerule, recurrenceException: stamp,
            }));
            this._applyEvents(events, `Moved "${stored.title || '(No title)'}"`);
        },

        /** The "12-4 AM" link in the gutter: it is the calendar's own option, so it is saved and shared like any setting. */
        setExtendedHours(on) {
            if (!this.calendar.options) this.calendar.options = {};
            this.calendar.options.extended = !!on;
        },

        /** Drag / resize from the calendar. */
        onCalendarEdit(shown) {
            // The grid hands back the display list (see displayEvents), which leaves out events a
            // color filter hides: change only the rows it names, keep every other row as stored.
            const key = (e) => `${e.id}|${e.recurrenceID || ''}`;
            const back = new Map(shown.map(e => [key(e), e]));
            const next = this.calendar.events.map(e => {
                const s = e && back.get(key(e));
                return s ? this.toStoredEvent(s, e) : e;
            });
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
            this.editorSaved = false;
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
            // An editor that closes without a save or delete is the "this was confusing or fiddly" signal.
            if (this.showEditor && !this.editorSaved) track(a => (a.editorAbandoned ? a.editorAbandoned() : a.track('editor_abandoned', {})));
            this.editorSaved = false;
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
            this.editorSaved = true;
            const events = [...this.calendar.events];
            const { _occurrenceOf, _occurrenceStart, ...data } = eventData;

            if (data._followingOf) {
                const { _followingOf, ...rest } = data;
                const series = events.find(e => e.id === _followingOf && !e.recurrenceID);
                if (series) {
                    const { events: cut, remaining } = this._cutSeries(series, _occurrenceStart);
                    let rule = rest.recurrencerule;
                    // Unchanged COUNT rule: the new part repeats only what was left.
                    const norm = (r) => String(r || '').split(';').filter(p => p.includes('=')).sort().join(';');
                    if (remaining !== null && norm(rule) === norm(series.recurrencerule)) rule = rule.replace(/COUNT=\d+/, `COUNT=${remaining}`);
                    cut.push(new Event(this.toStoredEvent({ ...rest, id: Utils.uuidv4(), recurrencerule: rule, recurrenceException: '' }, null)));
                    this._applyEvents(cut);
                    if (typeof AuthorSignal !== 'undefined') AuthorSignal.touch(this.calendar.id);
                    this.closeEditor();
                    return;
                }
            }
            if (_occurrenceOf) {
                // "Edit Event" on one occurrence: an exception row plus a stamp on the series.
                const i = events.findIndex(e => e.id === _occurrenceOf);
                if (i !== -1) {
                    const series = events[i];
                    const stamp = this._stamp(_occurrenceStart);
                    const list = String(series.recurrenceException || '').split(',').map(s => s.trim()).filter(Boolean);
                    if (!list.includes(stamp)) list.push(stamp);
                    events[i] = new Event({ ...series, recurrenceException: list.join(',') });
                    events.push(new Event({ ...this.toStoredEvent(data, null), id: Utils.uuidv4(), recurrenceID: series.id,
                        recurrencerule: series.recurrencerule, recurrenceException: stamp }));
                }
            } else if (data.id) {
                const i = events.findIndex(e => e.id === data.id && !e.recurrenceID === !data.recurrenceID);
                if (i !== -1) events[i] = new Event(this.toStoredEvent({ ...events[i], ...data }, events[i]));
                else {
                    // The row changed under the open editor (someone else saved it). Keep the
                    // user's edit rather than dropping it silently.
                    events.push(new Event(this.toStoredEvent(data, null)));
                }
            } else {
                events.push(new Event(this.toStoredEvent(data, null)));
                track(a => a.eventAdded('grid', this.calendar));
            }
            this._commitList(events, _occurrenceOf ? 'Edited event' : (data.id ? `Edited "${data.title || '(No title)'}"` : `Added "${data.title || '(No title)'}"`));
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

        confirmClaim() {
            if (this.calendar.id) {
                // Proceed with creation
                this.create();
                this.showClaimDialog = false;
            }
        },

        // Claim goes straight through, as in the main app (the "Name your calendar" interstitial
        // was dropped there); a taken name is explained inline with free alternatives.
        create() {
            let slug = this.calendar.id;
            if (!slug) {
                slug = Utils.randomID(8);
                this.calendar.id = slug;
            }

            // normalize
            slug = SlugManager.normalizeSlug(slug);
            this.calendar.id = slug;

            // Whether the name was chosen or just accepted is the whole naming question.
            const chosen = this.userHasEditedSlug;

            // check for existing
            CalendarDataService.checkExists(slug, () => {
                track(a => a.track('slug_claim_failed', { where: 'calendar_url', reason: 'taken' }));
                this.offerSlugAlternatives(slug);
            }, () => {
                // does not exist, proceed
                this.isLoading = true;
                CalendarDataService.createWithId(slug, this.calendar, () => {
                    track(a => a.calendarCreated(chosen, this.calendar));
                    if (chosen) {
                        track(a => a.track('slug_claimed', { where: 'calendar_url', slug_length: slug ? slug.length : 0, event_count_bucket: a.bucketEvents(this.calendar?.events?.length) }));
                    } else {
                        track(a => a.track('slug_autoassigned', { where: 'calendar_url', event_count_bucket: a.bucketEvents(this.calendar?.events?.length) }));
                    }
                    // success - clear localStorage so homepage starts fresh next time
                    this.clearLocalStorage();
                    // Record in recents here rather than relying on the post-redirect
                    // load to do it, so a calendar you just made is always in the list.
                    // Flagged `mine` so it's stored durably and never evicted by the
                    // recents cap -- this list is the only way back without a login.
                    this.recentManager.add(slug, this.calendar.title, true);
                    this.recentCalendars = this.recentManager.getAll();
                    this.showToast('Calendar created!', 'success');
                    window.location.href = calPath(slug);
                });
            });
        },

        handleSlugInput() {
            this.userHasEditedSlug = true;
            this.slugTaken = null;
        },

        // Show "taken" and up to 3 alternatives that are actually free. The message is up
        // at once; the options fill in when the (parallel) existence checks come back.
        offerSlugAlternatives(slug) {
            this.slugTaken = { slug, options: [] };
            const candidates = SlugManager.suggestSlugs(slug);
            const free = new Array(candidates.length).fill(false);
            let pending = candidates.length;
            const settle = () => {
                if (--pending > 0) return;
                // Only if it is still the same name: the user may have typed on or dismissed it.
                if (!this.slugTaken || this.slugTaken.slug !== slug) return;
                this.slugTaken.options = candidates.filter((_, i) => free[i]).slice(0, 3);
                track(a => a.track('slug_suggestion_shown', { count: this.slugTaken.options.length }));
            };
            if (!pending) return;
            candidates.forEach((c, i) => {
                CalendarDataService.checkExists(c, settle, () => { free[i] = true; settle(); });
            });
        },

        pickSlugAlternative(slug) {
            track(a => a.track('slug_suggestion_used', {}));
            this.calendar.id = slug;
            this.userHasEditedSlug = true;
            this.slugTaken = null;
            this.create();
        },

        randomizeId() {
            this.calendar.id = Utils.randomID(8);
            // Reset edited state if they randomize (treat as "auto" again, or maybe not? 
            // Let's keep it as "not edited" so they get the review dialog if they just clicked shuffle
            // Actually, if they clicked shuffle, they interacted. 
            // But let's err on safe side: if they just shuffled but didn't TYPE, show dialog to confirm.
            this.userHasEditedSlug = false;
        },

        renameCalendar() {
            if (!this.newCalendarId || !this.newCalendarId.trim()) return;

            let newId = this.newCalendarId.trim();
            // basic validation (alphanumeric, hyphens)
            if (!newId.match(/^[a-zA-Z0-9_\-]+$/)) {
                alert("Invalid name. Use letters, numbers, dashes, and underscores.");
                return;
            }

            // Check if current name is same as new name
            if (newId.toLowerCase() === this.calendar.id.toLowerCase()) {
                alert("New name must be different from current name.");
                return;
            }

            CalendarDataService.checkExists(newId, () => {
                alert("That name is already taken.");
            }, () => {
                // does not exist, proceed
                if (confirm(`Move calendar to pastecal.com/${newId}?`)) {
                    // Create copy with new ID
                    let newCalendar = JSON.parse(JSON.stringify(this.calendar));
                    newCalendar.id = newId;
                    newCalendar.title = newCalendar.title || "New Calendar";

                    const oldId = this.calendar.id;

                    CalendarDataService.createWithId(newId, newCalendar, () => {
                        // We don't delete the old one (safer, acts as a copy), but the
                        // recents entry has to move: leaving both would list a stale copy
                        // alongside the live calendar with no way to tell them apart.
                        const previous = this.recentManager.getAll()
                            .find(item => item.id === oldId);
                        this.recentManager.remove(oldId);
                        // Renaming your own calendar keeps it yours.
                        this.recentManager.add(newId, newCalendar.title, !!previous?.mine);
                        if (previous?.pinned) this.recentManager.togglePin(newId);
                        this.recentCalendars = this.recentManager.getAll();

                        window.location.href = calPath(newId);
                    });
                }
            });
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
            const cal = this.$refs.cal;
            if (!cal) { this.currentViewURL = window.location.href; return; }
            const d = cal.date;
            const currentDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const customMatch = cal.view.match(/^(\d+)\s+(Week|Month)s?$/);
            const viewParam = customMatch ? `custom&dur=${customMatch[1]}&unit=${customMatch[2].toLowerCase()}s` : cal.view.toLowerCase();
            // Through SlugManager so a read-only visitor never gets the edit id in the link.
            const baseURL = SlugManager.getViewerBaseURL(this.calendar, this.isReadOnly);
            this.currentViewURL = baseURL
                ? `${baseURL}?date=${currentDate}&view=${viewParam}`
                : window.location.href;
        },

        // ============================================================
        // REGION: URL Generation & Sharing
        // ============================================================

        // Owner-only — returns null in read-only mode so a forgotten v-if can't leak the edit id.
        getEditableURL() {
            if (this.isReadOnly) return null;
            return `${window.location.origin}/${this.calendar.id}`;
        },

        getEditableICSURL() {
            if (this.isReadOnly) return null;
            return `${window.location.origin}/${this.calendar.id}.ics`;
        },

        getReadOnlyICSURL() {
            // Use SlugManager for centralized read-only link operations
            return SlugManager.getReadOnlyICSURL(this.calendar);
        },

        /** The feed to hand out for subscribing: read-only when there is one, so subscribing never spreads edit access. */
        getSubscribeICSURL() {
            // Never the editable feed: these buttons hand the URL to third parties (Google,
            // Outlook, the OS), and the editable one carries the secret edit id. With no
            // read-only link yet the subscribe buttons are simply not offered.
            return this.getReadOnlyICSURL();
        },

        /** webcal:// hands the feed to the OS default calendar app (one tap instead of copy-paste). */
        getWebcalURL() {
            const url = this.getSubscribeICSURL();
            if (!url) return null;
            return url.replace(/^https?:\/\//, 'webcal://');
        },

        getGoogleSubscribeURL() {
            const webcal = this.getWebcalURL();
            if (!webcal) return null;
            return 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal);
        },

        getOutlookSubscribeURL() {
            // Outlook's add-from-web takes the https URL, not the webcal one.
            const url = this.getSubscribeICSURL();
            if (!url) return null;
            return 'https://outlook.live.com/calendar/0/addfromweb?url='
                + encodeURIComponent(url)
                + '&name=' + encodeURIComponent(this.calendar.title || 'PasteCal');
        },

        /** Records which subscribe path was used. */
        trackSubscribe(method) {
            track(a => a.calendarShared(method));
        },

        createReadOnlyLink() {
            // Use SlugManager for centralized read-only link operations
            return SlugManager.createReadOnlyLink(this.calendar);
        },

        customizeExistingLink() {
            if (!this.readOnlySlugInput.trim()) return;

            // Use SlugManager for centralized read-only link operations
            SlugManager.customizeReadOnlyLink(this.calendar, this.readOnlySlugInput.trim())
                .then(() => {
                    // Clear the input and hide the form
                    this.readOnlySlugInput = '';
                    this.showReadOnlySlug = false;
                });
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
            let notes = this.calendar.options?.notes || '';

            // Escape HTML special characters
            notes = notes.replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");

            // Convert URLs to hyperlinks safely
            // Match URLs starting with http://, https://, or ftp://
            notes = notes.replace(/(\b(https?|ftp):\/\/[-A-Z0-9+&@#\/%?=~_|!:,.;]*[-A-Z0-9+&@#\/%=~_|])/ig,
                '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');

            // Match URLs starting with "www." not preceded by '://'
            notes = notes.replace(/(^|\s)(www\.[\S]+(\b|$))/ig,
                '$1<a href="http://$2" target="_blank" rel="noopener noreferrer">$2</a>');

            // Convert line breaks to <br> tags
            notes = notes.replace(/\n/g, "<br>");

            return notes;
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
                this.searchResults = this.displayEvents.filter(event =>
                    event.title.toLowerCase().includes(this.searchQuery.toLowerCase())
                );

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
            this.colorFilters = this.COLORS.map(() => true);
        },

        // Keep one filter flag per color, preserving existing choices, whenever COLORS is replaced.
        syncColorFiltersLength() {
            const want = this.COLORS.length;
            if (this.colorFilters.length === want) return;
            const next = [];
            for (let i = 0; i < want; i++) next.push(this.colorFilters[i] !== false);
            this.colorFilters = next;
        },

        // The only definition of "visible": the grid is drawn from it and hiddenEventCount counts with it.
        isEventVisible(event) {
            return this.colorFilters[this.filterSlotFor(event)] !== false;
        },

        // Which color dot governs this event (a type with no slot reads as type 1 on screen).
        filterSlotFor(event) {
            const type = parseInt((event && (event.type || event.Type)) || 1);
            if (!Number.isFinite(type) || type < 1 || type > this.COLORS.length) return 0;
            return type - 1;
        },

        typeLabelFor(index) {
            const custom = this.calendar?.options?.typeLabels;
            const label = custom && custom[index];
            if (label && !/^Type \d+$/.test(label)) return label;
            return this.colorNameFor(index);
        },

        // Nearest plain-English name for a palette color, so a dot has a spoken label even when
        // its type was never given one.
        colorNameFor(index) {
            const hex = (this.COLORS[index] || '').replace('#', '');
            if (hex.length !== 6) return `Type ${index + 1}`;
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            if (max - min < 30) return max > 160 ? 'Light gray' : (max < 80 ? 'Black' : 'Gray');
            let hue;
            const d = max - min;
            if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
            else if (max === g) hue = ((b - r) / d + 2) * 60;
            else hue = ((r - g) / d + 4) * 60;
            const names = [
                [15, 'Red'], [45, 'Orange'], [70, 'Yellow'], [160, 'Green'],
                [200, 'Teal'], [250, 'Blue'], [290, 'Purple'], [340, 'Pink'], [360, 'Red'],
            ];
            return (names.find(([limit]) => hue <= limit) || [0, 'Red'])[1];
        },

        // A search result: show that event's week.
        jumpToEvent(event) {
            const cal = this.$refs.cal;
            if (cal) cal.goTo('Week', new Date(event.start));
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

        // First-run welcome. Deliberately narrow: it's for someone who has never
        // been here, landing on the homepage. Anyone who arrived at a shared link
        // came to read a calendar, not to be pitched the product.
        shouldShowWelcome() {
            try {
                if (localStorage.getItem('pastecal_welcome_seen')) return false;
            } catch (e) {
                // Private browsing with storage blocked: skip rather than nag on
                // every page load, since we'd have no way to remember a dismissal.
                return false;
            }

            // Checked from mounted(), before the load callback resolves
            // isExisting -- so test urlslug directly rather than going through
            // isHomepageCalendar, which isn't trustworthy this early.
            if (this.urlslug) return false;
            if (this.isReadOnly) return false;

            // Been here before, in any capacity: they don't need the pitch.
            if (this.recentManager && this.recentManager.getAll().length > 0) return false;

            return true;
        },

        maybeShowWelcome() {
            this.showWelcome = this.shouldShowWelcome();
        },

        dismissWelcome() {
            this.showWelcome = false;
            try {
                localStorage.setItem('pastecal_welcome_seen', '1');
            } catch (e) {
                console.warn('[welcome] unable to persist dismissal', e);
            }
        },

        welcomeShowHelp() {
            this.dismissWelcome();
            this.toggleHelp();
        },

        toggleNotes() {
            if (this.showNotes) {
                // Count notes as USED only when the panel closes with content in it.
                if ((this.calendar?.options?.notes || '').trim()) track(a => a.featureUsed('notes'));
                this.showNotes = false;
            } else {
                this.closeAllPanels();
                this.showNotes = true;
            }
        },

        toggleSearch() {
            if (this.showSearch) {
                this.showSearch = false;
                this.resetColorFilters();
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

        // Resolves globalSettings.dateFormat to a pattern, as the main app does for its pickers.
        // 'auto' inspects navigator.language: US locales use M/d/yy; ISO regions (Sweden, Hungary,
        // Korea, ...) use yyyy-MM-dd; everywhere else dd/MM/yyyy.
        resolveDateFormat() {
            const patterns = { us: 'M/d/yy', iso: 'yyyy-MM-dd', eu: 'dd/MM/yyyy' };
            const choice = this.globalSettings.dateFormat || 'auto';
            if (choice !== 'auto') return patterns[choice] || patterns.us;
            const locale = (navigator.language || 'en-US').toLowerCase();
            if (locale.startsWith('en-us')) return patterns.us;
            if (/^(sv|hu|ko|lt|et|lv|mn|ja)/.test(locale)) return patterns.iso;
            return patterns.eu;
        },

        handleQuickAddEvent(event) {
            // A start with no end ("standup tomorrow 9am") would be dropped at the write boundary
            // (CalendarDataService._dropIncompleteEvents) and vanish on reload: default one hour,
            // as the main app does. The picked color (type) is kept.
            const start = event.startDateTime;
            let end = event.endDateTime;
            if (start && !end) {
                const startMs = new Date(start).getTime();
                if (!isNaN(startMs)) end = new Date(startMs + 3600000).toISOString();
            }
            const r = this.store().dispatch({ type: 'add', event: { title: event.subject, start, end, type: event.type || 1, isAllDay: !!event.isAllDay } },
                { label: `Added "${(event.subject || '').trim()}"` });
            if (!r.ok) return;
            if (this.isExisting && typeof AuthorSignal !== 'undefined') AuthorSignal.touch(this.calendar.id);
            track(a => a.eventAdded('quick_add', this.calendar));
        },

        shareUrl(url, title) {
            if (navigator.share) {
                track(a => a.calendarShared('native'));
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
            let settings = null;
            try {
                settings = JSON.parse(localStorage.getItem('pastecal_global_settings'));
            } catch (e) {
                console.warn('Ignoring unreadable saved settings:', e && e.message);
            }
            if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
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
            // The calendar's own default view is known only now.
            this.applyDefaultView();
        },

        applyGlobalSettings() {
            // Everything else reaches NativeCalendar through props; the opening view does not.
            this.applyDefaultView();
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

        defaultColorForIndex(index) {
            if (index < this.DEFAULT_COLORS.length) return this.DEFAULT_COLORS[index];
            const extra = index - this.DEFAULT_COLORS.length;
            return this.EXTRA_COLORS[extra % this.EXTRA_COLORS.length];
        },

        addCategory() {
            if (this.COLORS.length >= this.MAX_COLORS) return;

            const index = this.COLORS.length;
            // Walk the extension palette from where the defaults left off, then wrap.
            // A color already in use is still better than a random one: it is at least
            // a color chosen to be legible.
            const next = this.EXTRA_COLORS[(index - this.DEFAULT_COLORS.length + this.EXTRA_COLORS.length) % this.EXTRA_COLORS.length]
                || this.EXTRA_COLORS[0];

            this.COLORS.push(next);
            this.localSettings.colors.push(next);
            this.localSettings.typeLabels.push(`Type ${index + 1}`);

            // One filter flag per color, or a dot toggles the wrong type.
            this.syncColorFiltersLength();

            this.storeColorsInCalendarOptions();
            this.storeTypeLabelsInCalendarOptions();
            this.updateColorCSS();

            track(a => a.featureUsed('category_added', String(this.COLORS.length)));

            // Focus the new row's label so it can be named without hunting for it.
            this.$nextTick(() => {
                const el = document.querySelector(`[data-category-label="${index}"]`);
                if (el) { el.focus(); el.select?.(); }
            });
        },

        updateEventColor(index, color) {
            if (index >= 0 && index < this.COLORS.length) {
                // Custom colors are a candidate paid feature (see pro.md's
                // whitelabel tier), and nobody currently knows if anyone changes
                // them from the defaults.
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
                this.localSettings.colors[index] = this.defaultColorForIndex(index);
                this.COLORS[index] = this.defaultColorForIndex(index);

                this.storeColorsInCalendarOptions();
                this.updateColorCSS();
            }
        },

        resetAllColors() {
            // Reset the COLORS, keep the COUNT. Someone with twelve categories who wants
            // the default palette back is asking for default colors, not to lose four
            // categories -- and dropping to eight left twelve labels pointing at eight
            // slots, so types 9-12 rendered in the fallback color while still being
            // listed and selectable.
            const count = Math.max(this.localSettings.typeLabels.length, this.DEFAULT_COLORS.length);
            const palette = [];
            for (let i = 0; i < count; i++) {
                palette.push(this.defaultColorForIndex(i));
            }
            this.localSettings.colors = palette;
            this.COLORS = [...palette];
            this.syncColorFiltersLength();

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

                // One filter flag per color (a palette of another size would misalign the dots).
                this.syncColorFiltersLength();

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

        /** The pill copies the VIEW-ONLY link (falling back to the edit link), as in the main app. */
        copyShareLink() {
            const url = this.getReadOnlyURL() || this.getEditableURL();
            if (!url) return;
            track(a => a.calendarShared('pill'));
            navigator.clipboard.writeText(url).then(() => {
                this.shareCopied = true;
                clearTimeout(this._shareCopiedTimer);
                this._shareCopiedTimer = setTimeout(() => { this.shareCopied = false; }, 1600);
            }).catch(() => this.showToast('Could not copy the link', 'error'));
        },

        copyToClipboard(textToCopy, buttonElement, method) {
            if (!textToCopy) {
                this.showToast('Nothing to copy', 'error');
                return;
            }

            if (method) track(a => a.calendarShared(method));

            navigator.clipboard.writeText(textToCopy).then(() => {
                const originalContent = buttonElement.innerHTML;
                const checkIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1 text-green-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>`;
                buttonElement.innerHTML = `${checkIcon} Copied!`;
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

        showToast(message, type = 'info', options = {}) {
            this.$refs.toast.display(message, type, options);
        },

        /**
         * The EventStore for this calendar -- the one place events change. It saves through
         * the existing path (calendar.setEvents -> CalendarDataService), so what is stored
         * and how it syncs are unchanged; it decides WHAT goes into that list.
         */
        store() {
            if (!this._eventStore) {
                this._eventStore = new EventStore({
                    getEvents: () => this.calendar.events,
                    commit: (list, info) => {
                        // The write gate refuses a save that shrinks the calendar unless the
                        // shrink was declared. The store knows the exact number, so it is
                        // declared here and nowhere else.
                        // Named by key as well, so a refused write knows WHICH rows were deleted
                        // on purpose instead of guessing (see CalendarDataService.sync).
                        if (info.shrink) {
                            const kept = new Set(list.map(EventStore.keyOf));
                            CalendarDataService.declareIntent(info.shrink,
                                (this.calendar.events || []).map(EventStore.keyOf).filter(k => !kept.has(k)));
                        }
                        this.calendar.setEvents(list);
                    },
                    onError: (err, command) => {
                        console.warn('[store] command failed:', err.message, command);
                        track(a => a.jsError('command_failed', err.message, (command && command.label) || (command && command.type) || 'command'));
                        this.showToast(`Couldn't save that change: ${err.message.replace(/^\w+: /, '')}`, 'error');
                    },
                });
            }
            return this._eventStore;
        },

        // Every list-shaped write (editor save, delete, drag, repeat edits) goes through the store as one
        // undoable batch: the rows that differ become commands, so Undo puts back exactly those rows.
        _commitList(next, label) {
            const commands = EventStore.changesBetween(this.calendar.events, next);
            if (!commands.length) return { ok: true };
            return this.store().dispatch({ type: 'batch', commands, label }, { label });
        },

        // Read the changes this calendar can undo. /history is written by a Cloud Function
        // on every write that changed events, and is read-only to clients -- so this is a
        // plain read with nothing to keep in sync.
        //
        // Only called when someone looks (the panel, Settings, a Cmd+Z with nothing local
        // to undo): the log can be large, and the header label has its own live stamp.
        async loadUndoEntries() {
            // Calls overlap (open panel + Cmd+Z + a refresh after an undo). Only the newest
            // may assign, or a slow older read would overwrite a fresher list.
            const seq = (this._undoLoadSeq = (this._undoLoadSeq || 0) + 1);
            const calendarId = this.calendar.id;
            if (!this.isExisting || !calendarId) {
                this.undoEntries = [];
                return this.undoEntries;
            }
            try {
                let rows = [];
                if (typeof CalendarDataService.loadUndoEntries === 'function') {
                    const cloudRows = await CalendarDataService.loadUndoEntries(calendarId);
                    if (Array.isArray(cloudRows) && cloudRows.length) {
                        rows = cloudRows;
                    }
                }
                if (!rows.length && typeof firebase !== 'undefined' && firebase.database) {
                    // Only the newest 20 entries are ever shown, so only they are downloaded:
                    // a calendar's history is 10-20x the calendar itself.
                    const snap = await firebase.database()
                        .ref('/history/' + calendarId).orderByKey().limitToLast(20).once('value');
                    snap.forEach(c => { rows.push({ key: c.key, ...c.val() }); });
                }
                if (seq !== this._undoLoadSeq || calendarId !== this.calendar.id) return this.undoEntries;

                rows.sort((a, b) => b.savedAt - a.savedAt);

                const keyOf = this.eventKey;
                // Full events, not just ids: detecting an EDIT means comparing values.
                const live = this.calendar.events.map(e => JSON.parse(JSON.stringify(e)));
                const label = (e) => ({ title: this.eventName(e), when: this.describeEventTime(e) });
                // 'added' entries carry no snapshot, so the chain steps over them.
                const snapshotNear = (from, step) => {
                    for (let j = from; j >= 0 && j < rows.length; j += step) {
                        if (rows[j].events) return rows[j].events;
                    }
                    return null;
                };

                const detailed = rows.slice(0, 20).map((r, i) => {
                    // Current entries say exactly what they did. Firebase drops empty
                    // arrays, so an 'added' entry (which also has no snapshot) is
                    // recognized by the missing snapshot rather than by its delta fields.
                    const isDelta = !!(r.removedEvents || r.changedEvents || (r.kind === 'added' && !r.events));
                    let lostEvents, editedPairs, addedEvents, delta;

                    if (isDelta) {
                        lostEvents = r.removedEvents || [];
                        editedPairs = (r.changedEvents || []).filter(p => p && p.from && p.to);
                        addedEvents = r.addedEvents || [];
                        delta = { removed: lostEvents, changed: editedPairs, added: addedEvents };
                    } else {
                        // Legacy entry: only the calendar as it was BEFORE the change. What
                        // it cost is the difference from whatever came next -- the next
                        // newer snapshot (rows are newest-first), or the live calendar.
                        const before = r.events || [];
                        const after = snapshotNear(i - 1, -1) || live;
                        const stillThere = new Set(after.map(keyOf));
                        lostEvents = before.filter(e => !stillThere.has(keyOf(e)));
                        // Only what the chain itself proves this change removed is safe to
                        // put back. A legacy entry is never used to remove or revert.
                        delta = { removed: lostEvents.slice(), changed: [], added: [] };

                        // The server counted a removal but the comparison found none: a
                        // later change put the events back (e.g. an undo). Name them from
                        // the next OLDER snapshot so the row is not a nameless "1 event
                        // deleted" -- display only; they are already on the calendar.
                        if (!lostEvents.length && (r.removed || 0) > 0) {
                            const reference = snapshotNear(i + 1, 1) || live;
                            const refKeys = new Set(reference.map(keyOf));
                            const candidates = before.filter(e => !refKeys.has(keyOf(e)));
                            lostEvents = candidates.length ? candidates : before.slice(-(r.removed || 1));
                        }

                        const afterByKey = new Map(after.map(e => [keyOf(e), e]));
                        editedPairs = before
                            .filter(e => afterByKey.has(keyOf(e)))
                            .map(e => ({ from: e, to: afterByKey.get(keyOf(e)) }));
                        const beforeKeys = new Set(before.map(keyOf));
                        addedEvents = (r.addedEvents && r.addedEvents.length)
                            ? r.addedEvents
                            : after.filter(e => !beforeKeys.has(keyOf(e)));
                    }

                    // An edit row names the event and says what changed; a pair whose
                    // difference no person would notice is not listed.
                    const visibleEdits = editedPairs.filter(pair => this.describeEventDiff(pair.from, pair.to));
                    const edited = visibleEdits.map(pair => ({
                        title: this.eventName(pair.from),
                        change: this.describeEventDiff(pair.from, pair.to),
                    }));
                    const lost = lostEvents.map(label);
                    const added = addedEvents.map(label);

                    // The events this entry touched -- what collapsing and the "already
                    // undone" check compare, since titles are neither unique nor stable.
                    const keys = [...new Set([
                        ...lostEvents.map(keyOf),
                        ...visibleEdits.map(p => keyOf(p.from)),
                        ...addedEvents.map(keyOf),
                    ])].sort();
                    const n = lost.length;

                    return {
                        key: r.key,
                        savedAt: r.savedAt,
                        // Which browser wrote it (null on entries from before writers
                        // were recorded). Collapsing and Cmd+Z both go by it.
                        writer: r.writer || null,
                        keys,
                        lost,
                        edited,
                        added,
                        // One per history entry, newest first. A collapsed row undoes every
                        // part in turn rather than jumping back to the oldest snapshot.
                        parts: [{ key: r.key, savedAt: r.savedAt, writer: r.writer || null, keys, delta }],
                        // An addition has nothing to put back -- the event is already
                        // there. Listing it without a button is honest; a no-op Restore is
                        // not. (Cmd+Z can still take an addition back: undoLastChange.)
                        canRestore: delta.removed.length > 0 || delta.changed.length > 0,
                        what: this.describeChange(r, lost, edited, added),
                        when: this.describeWhen(r.savedAt),
                        // Terse for the row's right-hand column; the full timestamp rides
                        // along for the tooltip, so nothing is lost by keeping it short.
                        ago: this.describeAgo(r.savedAt),
                        // Clock time, for use under a day heading where "1d ago" on every
                        // row is both redundant and unscannable. The heading carries the
                        // date; this carries the time within it.
                        atTime: new Date(r.savedAt).toLocaleTimeString(undefined, {
                            hour: 'numeric', minute: '2-digit',
                        }),
                        whenExact: this.describeExact(r.savedAt),
                        // "Restore" is the word people expect for this, and naming the
                        // unit keeps a count from reading as a bare number ("Put back 2").
                        restoreLabel: n === 1 ? 'Restore event'
                            : n > 1 ? `Restore ${n} events`
                                : edited.length === 1 ? 'Undo this edit'
                                    : edited.length > 1 ? `Undo ${edited.length} edits`
                                        : 'Undo this change',
                    };
                });

                this.undoEntries = this.collapseSessions(detailed).slice(0, 10);
                // An old calendar may predate the lastEditedAt stamp; the log still knows.
                const newest = this.undoEntries[0];
                if (newest && newest.savedAt > (this.lastEditedAt || 0)) {
                    this.lastEditedAt = newest.savedAt;
                    this.refreshRelativeTimes();
                }
            } catch (err) {
                // Never let a failed read break the settings panel.
                console.warn('[app] could not load undo history', err);
            }
            return this.undoEntries;
        },

        /**
         * Keep "Edited N ago" current from /history_meta/<id>/lastEditedAt, which the
         * server stamps on every real edit. A live listener updates the label when
         * somebody else changes a link-shared calendar while it is open -- the question it
         * exists to answer -- without downloading the history log on every echo.
         */
        watchLastEdited(calendarId) {
            if (!calendarId || typeof firebase === 'undefined') return;
            if (this._lastEditedRef && this._lastEditedId === calendarId) return;
            this.unwatchLastEdited();   // a different calendar: drop the old listener

            const db = firebase.database();
            this._lastEditedId = calendarId;
            this._lastEditedRef = db.ref('/history_meta/' + calendarId + '/lastEditedAt');
            this._lastEditedCb = this._lastEditedRef.on('value', (snap) => {
                const at = snap.val();
                if (typeof at === 'number') this.lastEditedAt = Math.max(at, this.lastEditedAt || 0);
                this.refreshRelativeTimes();
                // The list is only worth refreshing while someone is looking at it.
                // Deferred, since the history entry may land just after the stamp.
                if (this.showRecentChanges || this.showSettings) {
                    clearTimeout(this._undoRefreshTimer);
                    this._undoRefreshTimer = setTimeout(() => this.loadUndoEntries(), 1200);
                }
            }, (err) => console.warn('[app] could not watch lastEditedAt', err));

            // Our clock may be minutes off; "Edited 5m ago" for an edit made just now
            // reads as somebody else's change.
            this._serverOffsetRef = db.ref('.info/serverTimeOffset');
            this._serverOffsetCb = this._serverOffsetRef.on('value', (snap) => {
                this.serverTimeOffset = Number(snap.val()) || 0;
                this.refreshRelativeTimes();
            });

            // Relative labels go stale while the tab sits open ("just now" for an hour).
            clearInterval(this._relativeTimeTimer);
            this._relativeTimeTimer = setInterval(() => this.refreshRelativeTimes(), 60 * 1000);
        },

        unwatchLastEdited() {
            if (this._lastEditedRef) this._lastEditedRef.off('value', this._lastEditedCb);
            if (this._serverOffsetRef) this._serverOffsetRef.off('value', this._serverOffsetCb);
            clearInterval(this._relativeTimeTimer);
            clearTimeout(this._undoRefreshTimer);
            this._lastEditedRef = this._serverOffsetRef = null;
            this._lastEditedCb = this._serverOffsetCb = null;
            this._lastEditedId = null;
            this._relativeTimeTimer = null;
        },

        /**
         * Seed "Edited N ago" from the stamp that travels with the calendar (written by
         * CalendarDataService on every save) when the live /history_meta listener has not
         * answered yet, or the calendar has no server stamp. No network read: the server's
         * stamp, on the server's clock, always wins once it arrives.
         */
        loadLastEdit() {
            if (this.lastEditedAt == null && this.calendar && this.calendar.lastEditedAt) {
                this.lastEditedAt = this.calendar.lastEditedAt;
            }
            this.refreshRelativeTimes();
        },

        /** Re-render every relative time from its stored timestamp. */
        refreshRelativeTimes() {
            // Always relative and always short -- "Edited 2d ago" is scannable at a glance
            // where an absolute date is not; the exact time is one hover away.
            const at = this.lastEditedAt;
            this.lastEditLabel = at ? `Edited ${this.describeAgo(at)}` : '';
            this.lastEditExact = at ? this.describeExact(at) : '';
            for (const entry of this.undoEntries) {
                entry.ago = this.describeAgo(entry.savedAt);
                entry.when = this.describeWhen(entry.savedAt);
            }
        },

        /** Now, on the server's clock -- the clock history timestamps are written in. */
        serverNow() {
            return Date.now() + (this.serverTimeOffset || 0);
        },

        /** An event's identity: an occurrence exception shares its series' id. */
        eventKey(e) {
            return `${e.id}|${e.recurrenceID ?? ''}`;
        },

        eventName(e) {
            return e && e.title && e.title.trim() ? e.title.trim() : 'Untitled event';
        },

        /**
         * Two versions of an event are the same if nothing a person would see differs.
         * Firebase drops empty values and dates can round-trip as different strings, so
         * compare normalized rather than with JSON equality.
         */
        sameEvent(a, b) {
            if (!a || !b) return false;
            const norm = (v) => (v === undefined || v === null || v === '') ? null : v;
            const when = (v) => Event.toISOStringOrNull(v);
            return norm(a.title) === norm(b.title)
                && when(a.start) === when(b.start) && when(a.end) === when(b.end)
                && norm(a.description) === norm(b.description)
                && String(a.type ?? 1) === String(b.type ?? 1)
                && !!a.isAllDay === !!b.isAllDay
                && norm(a.recurrencerule) === norm(b.recurrencerule)
                && norm(a.recurrenceException) === norm(b.recurrenceException);
        },

        /** What turned `before` into `after`, in the same shape the server records. */
        deltaBetween(before, after) {
            const keyOf = this.eventKey;
            const plain = (e) => JSON.parse(JSON.stringify(e));
            const afterByKey = new Map(after.map(e => [keyOf(e), e]));
            const beforeKeys = new Set(before.map(keyOf));
            const delta = { removed: [], changed: [], added: [] };
            for (const e of before) {
                const now = afterByKey.get(keyOf(e));
                if (!now) delta.removed.push(plain(e));
                else if (!this.sameEvent(e, now)) delta.changed.push({ from: plain(e), to: plain(now) });
            }
            for (const e of after) {
                if (!beforeKeys.has(keyOf(e))) delta.added.push(plain(e));
            }
            return delta;
        },

        /**
         * Work out what undoing these changes would do to the calendar AS IT IS NOW,
         * without doing it. Deltas are applied in the order given (newest first).
         *
         * A targeted patch, never a snapshot restore: putting back an old snapshot also
         * wiped every later add and edit, by anyone. So each part is reversed only where
         * the calendar still shows it -- a deleted event comes back only if it is missing,
         * an edit is reverted only if the event still holds the edited version, and an
         * addition is removed only if it is still there untouched. Anything changed since
         * is left alone and reported.
         */
        planUndo(deltas) {
            const keyOf = this.eventKey;
            const next = this.calendar.events.map(e => new Event(e));
            const at = (k) => next.findIndex(e => keyOf(e) === k);
            const plan = { next, restored: [], reverted: [], removed: [], skipped: [] };

            // Each reversal checks the calendar as it is now: 'done' (already as it was),
            // 'skip' (changed since) or 'apply'.
            const restoreOp = (e) => ({
                subject: e, list: plan.restored,
                check: () => (at(keyOf(e)) !== -1 ? 'done' : 'apply'),
                apply: () => next.push(new Event(e)),
            });
            const removeOp = (e) => ({
                subject: e, list: plan.removed,
                check: () => {
                    const i = at(keyOf(e));
                    if (i === -1) return 'done';
                    return this.sameEvent(next[i], e) ? 'apply' : 'skip';
                },
                apply: () => next.splice(at(keyOf(e)), 1),
            });
            const revertOp = ({ from, to }) => {
                // The edit touched nothing but the series' exception dates -- what editing
                // or deleting ONE occurrence does to the master. Reverting the whole master
                // would also wipe exception dates added since (another occurrence edited),
                // so only this edit's own dates are taken back out, or put back.
                const exOnly = !from.recurrenceID && this.sameEvent(
                    { ...from, recurrenceException: null }, { ...to, recurrenceException: null });
                const target = (cur) => (exOnly
                    ? new Event({ ...cur, recurrenceException: this.revertExdates(cur.recurrenceException, from, to) })
                    : new Event(from));
                return {
                    subject: from, list: plan.reverted,
                    check: () => {
                        const i = at(keyOf(from));
                        if (i === -1) return 'skip';
                        if (this.sameEvent(next[i], from)) return 'done';
                        if (this.sameEvent(next[i], to)) return 'apply';
                        if (!exOnly) return 'skip';
                        return this.sameEvent(next[i], target(next[i])) ? 'done' : 'apply';
                    },
                    apply: () => { const i = at(keyOf(from)); next[i] = target(next[i]); },
                };
            };

            for (const d of deltas) {
                // A series master and its occurrence exceptions are one unit: undoing an
                // occurrence edit both hides the exception row and un-hides the date on the
                // master. Done piecemeal, the exception could go while the master revert
                // was skipped (its exception dates changed since), and the occurrence
                // vanished; the reverse would show it twice. So all of a unit, or none.
                const all = [
                    ...(d.removed || []).map(e => ({ row: e, op: restoreOp(e) })),
                    ...(d.changed || []).map(p => ({ row: p.from, op: revertOp(p) })),
                    ...(d.added || []).map(e => ({ row: e, op: removeOp(e) })),
                ];
                const series = new Set(all.filter(x => !x.row.recurrenceID && x.row.recurrencerule)
                    .map(x => String(x.row.id)));
                const unitOf = (row) => {
                    if (row.recurrenceID && series.has(String(row.recurrenceID))) return 's:' + row.recurrenceID;
                    if (!row.recurrenceID && series.has(String(row.id))) return 's:' + row.id;
                    return 'k:' + keyOf(row);
                };
                const units = new Map();
                for (const x of all) {
                    const u = unitOf(x.row);
                    if (!units.has(u)) units.set(u, []);
                    units.get(u).push(x.op);
                }
                for (const ops of units.values()) {
                    const states = ops.map(op => op.check());
                    if (states.includes('skip')) {
                        ops.forEach((op, i) => { if (states[i] !== 'done') plan.skipped.push(op.subject); });
                        continue;
                    }
                    ops.forEach((op, i) => {
                        if (states[i] !== 'apply') return;
                        op.apply();
                        op.list.push(op.subject);
                    });
                }
            }

            const nextKeys = new Set(next.map(keyOf));
            // What actually leaves the calendar -- the only number the write gate is told.
            plan.removingKeys = this.calendar.events.map(keyOf).filter(k => !nextKeys.has(k));
            plan.removing = plan.removingKeys.length;
            plan.touched = new Set([...plan.restored, ...plan.reverted, ...plan.removed].map(keyOf));
            plan.noop = plan.touched.size === 0;
            return plan;
        },

        /**
         * A series' exception dates (comma-separated EXDATEs) as they are now, with ONE
         * edit's change (from -> to) taken back: dates it added are removed, dates it
         * removed are put back, and anything else added since is kept.
         */
        revertExdates(current, from, to) {
            const list = (v) => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
            const was = new Set(list(from.recurrenceException));
            const became = new Set(list(to.recurrenceException));
            const out = list(current).filter(x => !(became.has(x) && !was.has(x)));
            for (const x of was) if (!became.has(x) && !out.includes(x)) out.push(x);
            return out.length ? out.join(',') : null;
        },

        /** Write a plan from planUndo, and remember the write as this session's own. */
        commitUndo(plan) {
            if (plan.noop) return;
            const before = this.calendar.events.map(e => new Event(e));
            // Through the store: it counts what leaves for the write gate (declared by key
            // in its commit hook), and the undo can itself be undone.
            const r = this.store().dispatch(
                { type: 'batch', commands: EventStore.changesBetween(this.calendar.events, plan.next) },
                { label: 'Undo from history' });
            if (!r.ok) { plan.noop = true; return; }
            // The server logs this undo as a change of its own; the /history fallback
            // must not then offer to undo the undo. Matched on exactly what we wrote, at
            // the time we wrote it (see isHandledHistory).
            this._handledUndo.push({ at: this.serverNow(), delta: this.deltaBetween(before, this.calendar.events) });
            if (this.showRecentChanges || this.showSettings) {
                clearTimeout(this._undoRefreshTimer);
                this._undoRefreshTimer = setTimeout(() => this.loadUndoEntries(), 1500);
            }
        },

        /** Say what an undo actually did -- never "Restored 12 events" when it removed one. */
        describeUndo(plan) {
            // A collapsed drag reverts one event several times over; it is still one event,
            // named as it ends up (the last version written for its key).
            const phrase = (all, verb) => {
                const list = [...new Map(all.map(e => [this.eventKey(e), e])).values()];
                return list.length === 1
                    ? `${verb} "${this.eventName(list[0])}"`
                    : `${verb} ${list.length} events`;
            };
            const parts = [];
            if (plan.restored.length) parts.push(phrase(plan.restored, 'Restored'));
            if (plan.reverted.length) parts.push(phrase(plan.reverted, 'Reverted'));
            if (plan.removed.length) parts.push(phrase(plan.removed, 'Removed'));
            const skippedList = [...new Map(plan.skipped.map(e => [this.eventKey(e), e])).values()];
            const skipped = skippedList.length;
            const since = skipped === 1
                ? `"${this.eventName(skippedList[0])}" was changed since, so it was left as is`
                : `${skipped} events were changed since, so they were left as is`;
            if (!parts.length) return skipped ? `Nothing undone: ${since}` : 'Nothing to undo: already as it was';
            const text = parts.map((p, i) => i ? p.charAt(0).toLowerCase() + p.slice(1) : p).join(', ');
            return skipped ? `${text}; ${since}` : text;
        },

        /**
         * True if this session already undid this history entry, or its own undo wrote it.
         *
         * Matched on what the entry DID, not just which events it touched: the writer id
         * names a browser, not a tab or session, so another tab's edit to the same event
         * inside the window would otherwise be taken for this session's undo and skipped
         * (before writers were recorded, a colleague's was too), and Cmd+Z undid
         * something older. A near miss is the safe failure -- an unmatched entry of ours plans as a
         * no-op or names what it would change; skipping someone else's change does not.
         */
        isHandledHistory(part) {
            if (this._undoneHistoryKeys.has(part.key)) return true;
            // savedAt is stamped after the debounced write and the Cloud Function have
            // both run, so it trails the moment we wrote by up to a cold start.
            return this._handledUndo.some(h => part.savedAt >= h.at - 2000
                && part.savedAt <= h.at + 60 * 1000
                && this.sameDelta(part.delta, h.delta));
        },

        /** Two deltas make the same change, compared on meaning (see sameEvent). */
        sameDelta(a, b) {
            if (!a || !b) return false;
            const keyOf = this.eventKey;
            const sameSet = (x, y) => {
                x = x || []; y = y || [];
                if (x.length !== y.length) return false;
                const byKey = new Map(y.map(e => [keyOf(e), e]));
                return x.every(e => this.sameEvent(e, byKey.get(keyOf(e))));
            };
            const tos = (d) => (d.changed || []).filter(p => p && p.from && p.to)
                .map(p => ({ ...p.to, id: p.from.id, recurrenceID: p.from.recurrenceID }));
            const any = (d) => (d.removed || []).length + (d.changed || []).length + (d.added || []).length;
            return any(a) > 0
                && sameSet(a.removed, b.removed)
                && sameSet(a.added, b.added)
                && sameSet(tos(a), tos(b));
        },

        /**
         * Plain language for what a change cost. Names the event wherever we know it: a row
         * reading "1 event deleted" with nothing named tells the user nothing they can act
         * on, which is the whole point of the list.
         */
        describeChange(entry, lost, edited, added) {
            const name = (list, verb) => {
                if (list.length === 1) return `${verb} "${list[0].title}"`;
                if (list.length === 2) return `${verb} "${list[0].title}" and "${list[1].title}"`;
                return `${verb} "${list[0].title}" and ${list.length - 1} more`;
            };

            const gone = (lost || []).map(e => ({
                title: (e.title && e.title.trim()) ? e.title : 'Untitled event',
            }));
            if (entry.kind === 'wiped' || entry.kind === 'deleted') {
                return gone.length ? `All events deleted (${gone.length})` : 'All events deleted';
            }
            if (gone.length) return name(gone, 'Deleted');

            const e = edited || [];
            if (e.length) return name(e, 'Edited');

            const a = added || [];
            if (a.length) return name(a, 'Added');

            const n = entry.removed || 0;
            if (n > 0) return n === 1 ? '1 event deleted' : `${n} events deleted`;
            const c = entry.changed || 0;
            if (c > 0) return c === 1 ? '1 event edited' : `${c} events edited`;
            const ad = entry.added || 0;
            return ad === 1 ? '1 event added' : `${ad} events added`;
        },

        /**
         * What actually changed between two versions of the same event, in the words a
         * person would use -- "renamed", "moved to Thu, Sep 17" -- or null if nothing
         * meaningful differs. Firebase drops empty values, so compare normalized.
         */
        describeEventDiff(from, to) {
            const norm = (v) => (v === undefined || v === null || v === '') ? null : v;
            const parts = [];
            if (norm(from.title) !== norm(to.title)) {
                parts.push(to.title && to.title.trim() ? `renamed to "${to.title}"` : 'title cleared');
            }
            if (norm(from.start) !== norm(to.start) || norm(from.end) !== norm(to.end)) {
                parts.push(`moved to ${this.describeEventTime(to)}`);
            }
            if (norm(from.description) !== norm(to.description)) parts.push('notes changed');
            if (String(from.type ?? 1) !== String(to.type ?? 1)) parts.push('color changed');
            if (!!from.isAllDay !== !!to.isAllDay) parts.push(to.isAllDay ? 'made all-day' : 'given a time');
            if (norm(from.recurrencerule) !== norm(to.recurrencerule)) parts.push('repeat changed');
            return parts.length ? parts.join(', ') : null;
        },

        /**
         * Fold a burst of writes into one row per thing the user actually did.
         *
         * The 500ms debounce writes repeatedly while somebody drags an event, so one
         * gesture lands as several history entries -- measured on /kalid: 14 entries from
         * about 4 real actions, with gaps of 1, 3, 5, 6 and 8 seconds. Listing them raw
         * gives five near-identical "Edited 'test' -- moved to..." rows for a single drag,
         * which buries the changes that matter. Google Docs collapses the same way, and
         * hides the individual versions behind a toggle.
         *
         * Two entries merge when they touch exactly the same events (by identity, not by
         * title: two events called "Standup" are not one event, and a rename changes the
         * title mid-run) AND each is within the gap of the one before it, so distinct edits
         * made back to back stay separate -- and only when one browser wrote them all: two
         * people nudging the same event are two changes, and undoing the row must not take
         * back a collaborator's along with yours. Entries with no recorded writer (older
         * than the field) count as one writer of their own, so they still collapse with
         * each other but never with a known writer's. Every entry in a run is kept: undoing the row
         * reverses each one in turn, newest first, which lands where the gesture began
         * without discarding unrelated changes the way restoring the oldest snapshot did.
         */
        collapseSessions(entries) {
            const SESSION_GAP_MS = 2 * 60 * 1000;
            const keysOf = (e) => (e.keys || []).join(',');
            // Only merge writes of the same KIND. A deletion and the restore that follows
            // it touch the same event within seconds, but they are opposite actions --
            // merging them made the deletion disappear from the list entirely, so there
            // was nothing left to undo.
            const kindOf = (e) => e.lost.length ? 'del'
                : (e.edited || []).length ? 'edit'
                    : (e.added || []).length ? 'add' : 'other';

            const out = [];
            for (const entry of entries) {           // newest first
                const prev = out[out.length - 1];
                // Measured from the OLDEST entry already in the run, so a long drag keeps
                // chaining while two edits minutes apart do not.
                const sameThing = prev
                    && prev.oldestAt - entry.savedAt < SESSION_GAP_MS
                    && kindOf(prev) === kindOf(entry)
                    && (prev.writer || null) === (entry.writer || null)
                    && keysOf(prev) === keysOf(entry)
                    && keysOf(entry) !== '';
                if (!sameThing) {
                    out.push({ ...entry, parts: [...entry.parts], oldestAt: entry.savedAt, mergedCount: 1 });
                    continue;
                }
                // Same burst: keep the newest row's wording, and every part to undo.
                prev.mergedCount += 1;
                prev.parts.push(...entry.parts);
                prev.oldestAt = entry.savedAt;
            }

            return out.map(e => e.mergedCount > 1
                ? { ...e, what: this.describeSession(e) }
                : e);
        },

        /**
         * Wording for a collapsed run, which describes the gesture rather than one write.
         *
         * The verb comes from what the run ENDED in -- a drag that finishes in a deletion
         * reads as a deletion, not as "Deleted X (4 changes)", which invites the reader to
         * wonder what the other three were.
         */
        describeSession(entry) {
            const n = entry.mergedCount;
            const lost = entry.lost || [];
            const edited = entry.edited || [];

            // A run that ends in a deletion is a deletion; the edits before it are noise.
            if (lost.length) return entry.what;
            if (edited.length === 1) return `Edited "${edited[0].title}" ${n} times`;
            if (edited.length > 1) return `${entry.what}, ${n} changes`;
            return entry.what;
        },

        /** Terse relative age: "just now", "5m ago", "3h ago", "2d ago", "6w ago". */
        describeAgo(ts) {
            if (!ts) return '';
            const s = Math.max(0, Math.round((this.serverNow() - ts) / 1000));
            if (s < 60) return 'just now';
            const m = Math.round(s / 60);
            if (m < 60) return `${m}m ago`;
            const h = Math.round(m / 60);
            if (h < 24) return `${h}h ago`;
            const d = Math.round(h / 24);
            if (d < 7) return `${d}d ago`;
            const w = Math.round(d / 7);
            if (w < 5) return `${w}w ago`;
            const mo = Math.round(d / 30);
            return mo < 12 ? `${mo}mo ago` : `${Math.round(d / 365)}y ago`;
        },

        /** The precise moment, for the tooltip. The year only when it is not this one. */
        describeExact(ts) {
            if (!ts) return '';
            const d = new Date(ts);
            return d.toLocaleString([], {
                weekday: 'short', month: 'short', day: 'numeric',
                year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
                hour: 'numeric', minute: '2-digit',
            });
        },

        /** When an event was scheduled, for the expanded detail list. */
        describeEventTime(e) {
            const d = new Date(e.start);
            if (isNaN(d.getTime())) return '';
            const date = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
            if (e.isAllDay) return `${date}, all day`;
            return `${date}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
        },

        describeWhen(ts) {
            if (!ts) return '';
            const d = new Date(ts);
            const mins = Math.round((this.serverNow() - ts) / 60000);
            if (mins < 1) return 'just now';
            if (mins < 60) return `${mins} min ago`;
            const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
            const today = new Date();
            if (d.toDateString() === today.toDateString()) return `today ${time}`;
            return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
        },

        /**
         * Undo one Recent changes row: every history entry folded into it, newest first,
         * patched onto the calendar as it is now (see planUndo).
         */
        undoChange(entry) {
            const plan = this.planUndo(entry.parts.map(p => p.delta));
            this.commitUndo(plan);
            if (!plan.noop) entry.parts.forEach(p => this._undoneHistoryKeys.add(p.key));
            this.showToast(this.describeUndo(plan), plan.noop ? 'info' : 'success');
        },

        /** Open the change history, refreshing it first so the list is never stale. */
        async openRecentChanges() {
            await this.loadUndoEntries();
            this.showRecentChanges = true;
        },

        /**
         * Offer to undo a deletion at the moment it happens -- the pattern Drive, Gmail and
         * Notion all use, and the one place a person is guaranteed to be looking. The undo is
         * the store's inverse command: it puts back exactly the rows that went, with their
         * ids, and leaves every other event as it is now (the old snapshot restore could
         * revert someone else's edit made in between).
         */
        offerUndo(message) {
            this.showToast(message, 'info', {
                actionLabel: 'Undo',
                action: () => this.undoLastLocal(),
            });
        },

        /**
         * Undo this tab's own last action through the store (exactly the rows it touched).
         * The server logs the undo as a change of its own, so it is remembered here too:
         * otherwise the /history fallback of the next Cmd+Z would offer to undo the undo.
         */
        undoLastLocal() {
            const before = this.calendar.events.map(e => new Event(e));
            const undone = this.store().undo();
            if (!undone) return null;
            this._handledUndo.push({ at: this.serverNow(), delta: this.deltaBetween(before, this.calendar.events) });
            this.showToast(`Undid: ${undone}`, 'success');
            return undone;
        },

        /**
         * Undo the most recent change, for Cmd/Ctrl+Z.
         *
         * (The keydown handler tries this tab's own EventStore stack first -- the server's
         * /history entry for something done a moment ago may not exist yet, and reading it
         * then undid an OLDER change.) This is the fallback, reached only when there is
         * nothing local left; it reads /history -- which still works after a
         * reload -- skipping what this session already undid, the entries its own undos
         * produced (otherwise a second Cmd+Z re-deletes what the first restored), and
         * entries with nothing left to undo.
         *
         * The fallback only takes entries THIS browser wrote. Cmd+Z reverting a
         * collaborator's change is a surprise nobody asked for, and two browsers pressing
         * it at once would race over the same entry. Entries with no recorded writer
         * predate the field and cannot be claimed; Recent changes still restores them.
         */
        async undoLastChange() {
            if (this._undoBusy) return;
            this._undoBusy = true;
            try {
                if (!this.isExisting) {
                    this.showToast('Nothing to undo', 'info');
                    return;
                }
                const rows = await this.loadUndoEntries();
                const me = CalendarDataService.writerId;
                for (const row of rows) {
                    const parts = row.parts.filter(p => p.writer && p.writer === me
                        && !this.isHandledHistory(p));
                    if (!parts.length) continue;
                    const plan = this.planUndo(parts.map(p => p.delta));
                    if (plan.noop) continue;
                    this.commitUndo(plan);
                    parts.forEach(p => this._undoneHistoryKeys.add(p.key));
                    this.showToast(this.describeUndo(plan), 'success');
                    return;
                }
                this.showToast('Nothing to undo', 'info');
            } finally {
                this._undoBusy = false;
            }
        },

    }
};

const app = Vue.createApp(CalendarVueApp)
    .component('nc-icon', NcIcon)
    .component('quick-add-button', QuickAddButton)
    .component('quick-add-dialog', QuickAddDialog)
    .component('welcome-dock', WelcomeDock);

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
