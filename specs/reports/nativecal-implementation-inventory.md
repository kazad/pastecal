# NativeCal Implementation Inventory

Audit date: 2026-07-16  
Working tree: `/Users/kazad/Dropbox/computer/Projects/pastecal/.claude/worktrees/nativecal-parity`  
Scope: all files under `public/nativecal/` plus shared files in `public/` loaded via `<script>` tags in `nativecal/index.html`.

---

## V — Views

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| V-01 | **Day view** | Vertical time grid, single column; 50px/hr; scrollable | `NativeCalendar.js:362`, `TimeGridView` template |
| V-02 | **Week view** | Vertical time grid, 7 columns; same 50px/hr grid; respects `firstDayOfWeek` | `NativeCalendar.js:362`, `TimeGridView` template |
| V-03 | **Month view** | 42-cell grid (6 rows × 7 cols) aligned to configured first day | `NativeCalendar.js:348`, `MonthView` template |
| V-04 | **Year view** | 12 mini-month cards in a 3-col responsive grid; event count badge; top-colors strip; clickable to jump to month | `NativeCalendar.js:387`, year-view inline component |
| V-05 | **Agenda view** | Chronological list for a 14-day window (2 weeks); grouped by day; event color dot; All-day badge; shows "(No upcoming events)" placeholder | `NativeCalendar.js:405`, agenda-view inline component |
| V-06 | **Custom-duration view** | Configurable N × Weeks or N × Months; Weeks renders one continuous flat grid; Months renders N stacked month grids | `NativeCalendar.js:392`, custom-view inline component; `NativeCalendar.js:563–595` |
| V-07 | **First day of week** | `weekStartsOn` computed from `firstDayOfWeek` prop (0=Sun, 1=Mon); applied to month grid, week grid header, year mini-months, custom view | `NativeCalendar.js:452–463` |
| V-08 | **Start hour** | `hourStart` computed from `startHour` prop (e.g. `'05:00'`); clips the top of Day/Week grids | `NativeCalendar.js:468–475` |
| V-09 | **Extended hours** | `extended` prop forces `hourStart = 0` (shows full 24h) | `NativeCalendar.js:469` |
| V-10 | **Custom view duration/unit** | `customDuration` and `customUnit` props; toolbar button label auto-updates (e.g. "3 Months") | `NativeCalendar.js:479`, `562–595` |
| V-11 | **Current-time indicator** | Red horizontal line + dot in Day/Week grids; updated every 60 s; offset by `hourStart` | `NativeCalendar.js:1011–1023`, `TimeGridView.js:128–131` |
| V-12 | **Today highlight** | Month/Year/Custom cells with today's date get blue number badge | `MonthView.js:48`, `NativeCalendar.js:528` |
| V-13 | **Out-of-month dimming** | Non-current-month cells in Month view get `bg-disabled opacity-50` class | `MonthView.js:48` |
| V-14 | **Recurrence expansion** | `processedEvents` computed expands `event.recurrencerule` via `rrule.js` into visible date range; handles UTC/local-time correction; marks instances with `isRecurringInstance: true` | `NativeCalendar.js:626–733` |
| V-15 | **Event overlap layout** | Day/Week: events are packed into non-overlapping columns; each column gets equal width fraction | `NativeCalendar.js:741–768` |
| V-16 | **Recurring instance indicator** | `↻` prefix on event chip in all views | `MonthView.js:71`, `TimeGridView.js:157`, `NativeCalendar.js:298` |
| V-17 | **Date-range title in toolbar** | Day: `MMMM d, yyyy`; Week: `MMM d – MMM d`; Agenda: `Agenda: MMM d – MMM d`; Year: `yyyy`; Custom: range formatted same as week | `NativeCalendar.js:508–525` |

---

## T — Toolbar / Header

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| T-01 | **Prev/Today/Next navigation** | Three-button grouped control; per-view step size (Day: 1 day, Week: 1 week, Month: 1 month, Year: 1 year, Agenda: 2 weeks, Custom: N weeks/months) | `NativeCalendar.js:539–555`, `CalendarToolbar` template |
| T-02 | **View switcher** | Six buttons: Day / Week / Month / Custom / Year / Agenda; active view gets `bg-1 text-blue-600 shadow-sm`; Custom button shows dynamic label (e.g. "3 Months") | `NativeCalendar.js:476`, `CalendarToolbar` template |
| T-03 | **Calendar title (desktop)** | Editable on click; shows tooltip "Click to edit title" when not editing; blur/Enter to save; hidden while loading | `index.html:357–374`, `CalendarTitle` component |
| T-04 | **Calendar title (mobile)** | Absolutely centered in row 1 of mobile header; same edit behavior | `index.html:175–180`, `CalendarTitle` component |
| T-05 | **Notes toggle button** | Icon + "Notes" label (desktop), icon only (mobile); opens Notes panel | `index.html:376–392`, `index.html:181–188` |
| T-06 | **Search button (desktop)** | Magnifying-glass icon with tooltip; toggles Search panel | `index.html:315–326` |
| T-07 | **Settings button (desktop)** | Gear icon with tooltip; toggles Settings panel | `index.html:329–340` |
| T-08 | **Quick-add button** | `<quick-add-button>` — only shown when `canEdit`; opens QuickAddDialog | `index.html:343–345`, `QuickAddButton.js` |
| T-09 | **Share pill (existing calendar)** | Shows `pastecal.com/<slug>` in rounded pill; click opens Share panel; tooltip "Get links…" | `index.html:440–464` |
| T-10 | **View-Only pill** | "View Only" pill in read-only mode; click opens Share panel | `index.html:413–435` |
| T-11 | **Claim URL input (new calendar)** | Desktop: integrated pill input + "Claim URL" button; Mobile: row 2 with `/` prefix + "Claim" button | `index.html:467–500`, `index.html:242–253` |
| T-12 | **PasteCal logo / recents dropdown** | Click or hover (non-touch) opens `NavigationDropdown`; hover has 300ms close delay | `index.html:265–296`, `app.js:1175–1190` |
| T-13 | **Help button** | Shows Help panel | `index.html:302–312` |
| T-14 | **Mobile kebab menu** | Three-dot button at top-right; opens dropdown with: Search, Quick Add, Settings, Help | `index.html:200–238` |
| T-15 | **Mobile share button** | Visible when `isExisting`; opens Share panel | `index.html:194–198` |
| T-16 | **Engine badge / back-link** | Fixed bottom-left badge "⚡ Native engine · view in Syncfusion"; links back to same slug/params on the Syncfusion renderer | `index.html:1181–1210` |

---

## E — Event CRUD

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| E-01 | **Natural-language quick-add (toolbar)** | `QuickAddDialog` parses free text via `chrono-node`; preview shows subject/start/end; Enter/Create button creates event | `public/components/QuickAddDialog.js:98`, `utils.js:233–261` |
| E-02 | **NL parsing details** | Subject extracted after removing time text; duration parsed via regex (`for 1 hour`, `in 90 minutes`, `for 2 days`); default duration 1 h if none given | `utils.js:233–294` |
| E-03 | **NL quick-add keyboard shortcut** | `Cmd/Ctrl+E` opens QuickAddDialog anywhere; `Escape` closes it | `QuickAddDialog.js:118–128`, `app.js:436–443` |
| E-04 | **Click-cell quick create (time grid)** | Click in Day/Week grid maps Y position to hour (offset by `hourStart`); emits `event-create` with 1-hour timed slot; shows ghost event preview | `NativeCalendar.js:883–895`, `TimeGridView.js:124` |
| E-05 | **Click-cell quick create (month/custom)** | Click on a month or custom-view cell creates an all-day event for that date; ghost event chip shown | `NativeCalendar.js:876–881`, `MonthView.js:51` |
| E-06 | **Quick-create popover** | Appears after cell click; title input auto-focused; shows time range; Enter saves; "More Details" escalates to full editor | `QuickCreatePopover.js:1–109` |
| E-07 | **Event popover (click existing event)** | Shows title (blue header), edit + delete icon buttons, date/time row, recurring badge (if applicable), description (if set); positioned near click with bounds-clamping | `EventPopover.js:1–73`, `app.js:812–837` |
| E-08 | **Popover — edit action** | "Edit" pencil button in popover emits `@edit` → `openEditorForEvent` → opens `EventEditor` | `EventPopover.js:19`, `app.js:840–845` |
| E-09 | **Popover — delete action** | Trash icon button in popover emits `@delete`; calls `handleDeleteEvent` which filters events array and saves | `EventPopover.js:21`, `app.js:878–883` |
| E-10 | **Full event editor — subject** | Title text input; placeholder "Add title"; auto-focused on open | `EventEditor.js:16–19`, `EventEditor.js:263–268` |
| E-11 | **Full event editor — start/end** | `datetime-local` inputs (or `date` inputs when All Day); validates order (`endTs > startTs`) | `EventEditor.js:30–41`, `EventEditor.js:282–291` |
| E-12 | **Full event editor — all-day toggle** | Checkbox; switching type converts stored timestamps and reformats displayed inputs | `EventEditor.js:24–26`, `EventEditor.js:241–261` |
| E-13 | **Full event editor — recurrence FREQ** | `<select>`: Does not repeat / Daily / Weekly / Monthly / Yearly | `EventEditor.js:49–55` |
| E-14 | **Full event editor — recurrence INTERVAL** | Numeric input "Every N day(s)/week(s)…" shown when FREQ is set | `EventEditor.js:58–65` |
| E-15 | **Full event editor — recurrence UNTIL** | Date input "Until (Optional)" shown when FREQ is set | `EventEditor.js:66–69` |
| E-16 | **Full event editor — BYDAY / COUNT** | NOT IMPLEMENTED. Editor exposes only FREQ / INTERVAL / UNTIL. No day-of-week picker, no COUNT field. | `EventEditor.js:44–70` |
| E-17 | **Full event editor — color / type** | 8 color swatches (matching calendar palette); click selects type; selected swatch gets `ring-2 ring-offset-1 ring-black` | `EventEditor.js:74–84` |
| E-18 | **Full event editor — description** | Textarea; `rows=3`; stored as `event.description` | `EventEditor.js:86–91` |
| E-19 | **Full event editor — delete button** | "Delete" button visible only on existing events (not new); confirm dialog before deletion | `EventEditor.js:95–97`, `EventEditor.js:327–330` |
| E-20 | **Editor recurrence parse on open** | Existing event's `recurrencerule` string parsed via `rrule.rrulestr` to populate Freq/Interval/Until dropdowns | `EventEditor.js:177–231` |
| E-21 | **Editor saves RRULE string** | On save emits `FREQ=…;INTERVAL=…;UNTIL=…` into `event.recurrencerule` | `EventEditor.js:293–320` |
| E-22 | **Recurring instance edit scoping** | NOT IMPLEMENTED. Clicking a recurring instance opens the popover for the original master event; drag is disabled for instances. No "Edit this occurrence / Edit series" dialog. | `NativeCalendar.js:900–911`, `NativeCalendar.js:920–922` |
| E-23 | **Save event (create)** | New event gets new UUID; pushed into `calendar.events`; debounced Firebase sync | `app.js:856–875`, `Calendar.js:47–53` |
| E-24 | **Save event (update)** | Existing event merged in-place by id; array replaced; debounced Firebase sync | `app.js:861–873` |
| E-25 | **Delete event** | Filters by id; syncs to Firebase | `app.js:878–883` |
| E-26 | **Default event type** | New quick-create events default to `type: 1`; editor defaults to `type: 1` when not set | `app.js:793`, `EventEditor.js:235` |

---

## D — Direct Manipulation (Drag / Resize)

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| D-01 | **Drag-move in time grid (Day/Week)** | `mousedown` on event starts drag; `action: 'time-move'`; delta Y mapped to 30-min snapped minutes; event start/end updated live during drag | `NativeCalendar.js:916–936`, `NativeCalendar.js:962–968` |
| D-02 | **Drag-move in month/custom view** | `action: 'month-move'`; maps cursor to `[data-date]` cell; shifts event by whole calendar days preserving time-of-day and duration | `NativeCalendar.js:980–997` |
| D-03 | **Resize (bottom handle, time grid)** | `.resize-handle` div at bottom of event card; `action: 'resize'`; delta Y snapped to 30 min; minimum duration 30 min | `TimeGridView.js:161`, `NativeCalendar.js:969–979` |
| D-04 | **Drag snap interval** | 30 minutes for both move and resize in time grid | `NativeCalendar.js:964–966`, `NativeCalendar.js:972–974` |
| D-05 | **Drag threshold** | Drag begins only after 5px movement in X or Y; prevents accidental drag on click | `NativeCalendar.js:941–948` |
| D-06 | **Ghost event (month drag)** | Fixed-position ghost chip follows cursor during `month-move` | `NativeCalendar.js:410–414` |
| D-07 | **Ghost slot (time-grid drag)** | Dashed-border overlay shown at original position in the source day column | `TimeGridView.js:133–137` |
| D-08 | **Ghost for quick-create (time grid)** | Dashed-border preview at click-snapped slot before popover appears | `TimeGridView.js:139–143` |
| D-09 | **Ghost for quick-create (month)** | Dashed chip shown in target cell | `MonthView.js:58–63` |
| D-10 | **Read-only disables drag/create** | `startDrag` and `createMonthEvent`/`createTimeEvent` return early when `props.readOnly` | `NativeCalendar.js:917`, `877`, `884` |
| D-11 | **Recurring instances not draggable** | `startDrag` returns early if `event.isRecurringInstance` | `NativeCalendar.js:920–922` |
| D-12 | **Drag cleanup after drop** | `stopDrag` emits `update:events` with the mutated array; sets `wasDragging = true` for 50 ms to suppress the click-to-open-popover on mouseup | `NativeCalendar.js:999–1008` |
| D-13 | **Multi-cell selection (month)** | NOT IMPLEMENTED. No range-select / rubber-band. |  |
| D-14 | **Top-edge resize** | NOT IMPLEMENTED. Only bottom handle exposed. | `TimeGridView.js:161` |
| D-15 | **All-day row in time grid** | NOT IMPLEMENTED. No sticky all-day row in Day/Week views; all-day events are only visible in Month/Agenda. |  |

---

## P — Panels & Overlays

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| P-01 | **Notes panel** | Textarea for editing `calendar.options.notes`; read-only mode shows linkified/escaped HTML with `<br>` line breaks; toggled via Notes button | `index.html:517–526`, `app.js:1085–1108` |
| P-02 | **Search panel** | Full-text search on `event.title`; results sorted newest-first; click result calls `jumpToEvent`; color filter swatches | `index.html:527–565`, `app.js:1127–1138` |
| P-03 | **Search — color filter** | 8 color swatches toggle `colorFilters[]`; filters are reset on panel close | `index.html:554–563`, `app.js:1140–1145` |
| P-04 | **Search — jump to event** | `jumpToEvent` sets `forcedView` (Day for timed / Month for all-day) and `forcedDate`; closes panels; opens event popover via `handleEventClick` | `app.js:1148–1166` |
| P-05 | **Help panel** | Static informational content: "Shared calendars that just work", 4 FAQ cards, GitHub feedback link | `index.html:566–665` |
| P-06 | **Share panel** | 2×2 grid: Edit Access URL, View-Only URL (auto-created), Current View URL, Phone/Apps ICS links | `index.html:667–855` |
| P-07 | **Share — edit access URL** | `origin/calendar.id`; Copy button with ✓ feedback; Web Share API button (when `navigator.share` available) | `index.html:688–705`, `app.js:1043–1046` |
| P-08 | **Share — view-only URL** | Auto-generated via `SlugManager`/Firebase `createPublicLink` function; shown as `origin/view/<slug>`; short alias shown; "Customize URL" expander | `index.html:708–770`, `SlugManager.js:9–43` |
| P-09 | **Share — current view URL** | `origin/<slug>?date=YYYY-MM-DD&view=<view>`; updates every 100 ms while panel is open | `index.html:788–804`, `app.js:1020–1036`, `app.js:1110–1116` |
| P-10 | **Share — ICS links** | Full-access `.ics` and view-only `.ics` URLs; Copy buttons | `index.html:822–850`, `app.js:1048–1056` |
| P-11 | **Settings panel** | Two-column layout: Personal Settings (left) + Calendar Settings (right) | `index.html:857–1065` |
| P-12 | **Settings — first day of week** | Select: Sunday / Monday; saved to `pastecal_global_settings` in localStorage | `index.html:871–877`, `app.js:1438` |
| P-13 | **Settings — time format** | Select: 12-hour / 24-hour; same localStorage key | `index.html:878–884` |
| P-14 | **Settings — date format** | Select: Auto / US / ISO / European; resolves to date-fns patterns passed to renderer and popovers | `index.html:885–894`, `app.js:1470–1478` |
| P-15 | **Settings — personal default view** | Select: Day/Week/Month/Custom/Year/Agenda; when Custom selected shows N + Weeks/Months sub-controls | `index.html:899–926` |
| P-16 | **Settings — start hour** | Select: 12 AM / 5 AM / 6 AM / 7 AM / 8 AM / 9 AM | `index.html:929–939` |
| P-17 | **Settings — theme** | Select: Auto (System) / Light / Dark; applies `data-theme` on `<html>`; auto reads `prefers-color-scheme` | `index.html:942–959`, `app.js:611–623` |
| P-18 | **Settings — event colors & labels** | 8 rows with native `<input type="color">` + text label input; clicking color circle opens native picker; Reset colors button (visible when customized) | `index.html:971–995`, `app.js:1522–1554` |
| P-19 | **Settings — calendar default view** | Per-calendar override; if set, forces all viewers to open on that view; options same as personal + Auto (let user preference load); Custom sub-controls | `index.html:999–1031` |
| P-20 | **Settings — extended hours checkbox** | Toggles `calendar.options.extended`; shows 12–4 AM block in time grid | `index.html:1036–1040` |
| P-21 | **Settings — locale auto-detect** | On first visit (no saved settings) auto-detects 12/24h format and first day of week from `navigator.language` + `Intl.Locale.getWeekInfo` | `app.js:1352–1435` |
| P-22 | **Settings — rename/move calendar** | COMMENTED OUT. Code exists but is wrapped in an HTML comment block. | `index.html:1042–1061` |
| P-23 | **Recents dropdown** | Shows last 10 visited calendars + pinned; sorted pinned-first then by lastVisited; toggle-pin and remove actions; hover-opens on desktop; click-opens on touch | `NavigationDropdown.js`, `utils.js:89–145`, `app.js:1168–1190` |
| P-24 | **Claim dialog (new calendar)** | Modal prompts user to name their calendar before first save (intervention for users who never edit the slug) | `index.html:1127–1170`, `app.js:888–903` |
| P-25 | **Toast notifications** | `<toast-notification ref="toast">` used for success/error messages (e.g. "Calendar created!", copy feedback) | `ToastNotification.js`, `app.js:1736` |
| P-26 | **Close-all panels button** | X button in the panel wrapper; `closeAllPanels()` closes whichever panel is open | `index.html:508–515`, `app.js:1246–1266` |
| P-27 | **Panel mutual exclusion** | Opening any panel closes all others via `closeAllPanels()` → individual toggle | `app.js:1206–1265` |
| P-28 | **Event editor overlay** | Fixed-position modal with semi-opaque backdrop; click-outside closes; max-height 90vh with internal scroll | `EventEditor.js:3–106` |
| P-29 | **Color filter applied to search only** | `colorFilters` array declared but only `searchEvents()` uses it to filter results; calendar view does NOT filter by color | `app.js:133`, `app.js:1127–1138` |

---

## K — Keyboard

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| K-01 | **Cmd/Ctrl+E — open quick-add dialog** | Registered globally on `window keydown`; fires `quickAddDialog.showDialog()`; also handled inside `QuickAddDialog` itself | `app.js:436–443`, `QuickAddDialog.js:119–122` |
| K-02 | **Escape — close event editor** | Topmost-first: closes editor if open | `app.js:449` |
| K-03 | **Escape — close event popover** | Closes popover if open (editor already closed) | `app.js:450` |
| K-04 | **Escape — close quick-create popover** | Closes quick-create if open | `app.js:451` |
| K-05 | **Escape — close side panels** | Closes whichever panel is open (Help/Notes/Search/Share/Settings) | `app.js:452` |
| K-06 | **Escape — close recents dropdown** | Closes recents if open | `app.js:453` |
| K-07 | **Escape — close mobile menu** | Closes mobile kebab menu if open | `app.js:454` |
| K-08 | **Escape — close quick-add dialog** | Handled inside `QuickAddDialog` independently | `QuickAddDialog.js:124–127` |
| K-09 | **Enter in quick-add textarea** | Submits event creation (Shift+Enter inserts newline) | `QuickAddDialog.js:111–116` |
| K-10 | **Enter in quick-create title input** | Triggers `save()` | `QuickCreatePopover.js:27` |
| K-11 | **Enter in claim dialog input** | Triggers `confirmClaim()` | `index.html:1154` |
| K-12 | **Arrow key navigation** | NOT IMPLEMENTED. No arrow-key date navigation in any view. |  |
| K-13 | **Tab/focus management in editor** | Relies on browser defaults; `titleInput` auto-focused on open | `EventEditor.js:263–268` |

---

## U — URL / Routing

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| U-01 | **Slug parsing** | Reads first path segment after `CAL_BASE` (`/nativecal`); validates `[a-zA-Z0-9_-]{1,39}`; normalizes to lowercase | `app.js:50–64` |
| U-02 | **`?native=1` opt-in redirect** | Handled in the main Syncfusion `index.html` before Vue mounts; strips `native` param and redirects to `/nativecal/<slug>[?params]` | `public/index.html:16–28` |
| U-03 | **Read-only route `/view/<slug>`** | Parsed in `mounted()`; calls Firebase `lookupCalendar` function; subscribes via `subscribe_readonly` | `app.js:303–357` |
| U-04 | **`?view=` / `?v=` deep link** | URL param parsed in `resolvedDefaultView`; maps short aliases (d/w/m/y/a/c → Day/Week/…) | `app.js:263–265` |
| U-05 | **`?date=` / `?d=` deep link** | URL param parsed in `resolvedSelectedDate` via `Utils.parseDate`; drives `selectedDate` prop | `app.js:278–287` |
| U-06 | **View/date kept in URL** | `handleViewChange` updates `calView` and `calDate`; `updateCurrentViewURL` builds the shareable URL; exposed in Share panel "Current View" | `app.js:1013–1036` |
| U-07 | **Homepage (no slug)** | `urlslug = null` → loads from `localStorage("calendar")` or creates sample event; stays on homepage | `app.js:386–430` |
| U-08 | **Claim new URL** | `create()` / `confirmClaim()` → `_performCreate()` → `CalendarDataService.createWithId` + `window.location.href = '/' + slug` | `app.js:888–938` |
| U-09 | **Engine badge back-link** | Plain HTML script strips `/nativecal` from path, removes `?native`, builds Syncfusion equivalent URL | `index.html:1195–1210` |
| U-10 | **Custom view in share URL** | `view=custom&dur=N&unit=months` | `app.js:1024–1026` |

---

## S — Data / Persistence

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| S-01 | **Firebase Realtime DB — read (editable)** | `CalendarDataService.findAndSubscribe` → `_subscribeExact` calls `.on('value', ...)` for live updates | `CalendarDataService.js:100–138`, `app.js:360–385` |
| S-02 | **Firebase Realtime DB — live sync** | `.on('value', ...)` listener fires on any remote change; `calendar.import(c)` merges it into Vue reactive state | `CalendarDataService.js:29–66` |
| S-03 | **Firebase Realtime DB — write (debounced)** | `CalendarDataService.debounce_sync` debounces writes 500 ms; sanitizes `undefined` → `null` before every write | `CalendarDataService.js:163–165`, `CalendarDataService.js:14–26` |
| S-04 | **Firebase Realtime DB — read-only path** | `subscribe_readonly` subscribes to `/calendars_readonly/<slug>` | `CalendarDataService.js:142–152` |
| S-05 | **Firebase Functions** | `lookupCalendar` callable used for case-insensitive slug resolution and read-only detection; `createPublicLink` callable creates view-only link | `app.js:316–356`, `SlugManager.js:11` |
| S-06 | **localStorage — homepage draft** | `"calendar"` key: saves full calendar object (id, title, events, options) when on homepage; cleared on claim | `app.js:710–727`, `app.js:933` |
| S-07 | **localStorage — global settings** | `"pastecal_global_settings"` key: saves firstDayOfWeek, timeFormat, dateFormat, defaultView, customViewDuration, customViewUnit, startHour, darkMode | `app.js:1333–1454` |
| S-08 | **localStorage — recent calendars** | `"recentCalendars"` key: managed by `RecentCalendars` class; max 10 unpinned + unlimited pinned; sorted pinned-first | `utils.js:89–145` |
| S-09 | **Event model** | `Event` class normalizes SyncFusion field names (`Subject`/`StartTime`) and nativecal names (`title`/`start`); strips `undefined` → `null` for Firebase | `models/Event.js` |
| S-10 | **Calendar model** | `Calendar` class; `setEvents()` maps raw objects through `Event` constructor then calls `CalendarDataService.debounce_sync` | `models/Calendar.js` |
| S-11 | **Recurrence rule storage** | `event.recurrencerule` = RRULE string (e.g. `FREQ=WEEKLY;INTERVAL=1;UNTIL=20260101T235959`); no separate exception tracking via `recurrenceException` for instance edits | `EventEditor.js:293–320`, `Event.js:9–10` |
| S-12 | **ICS export links** | URL generation only (`/<slug>.ics` and `/view/<viewSlug>.ics`); actual ICS generation handled server-side (not in this codebase) | `app.js:1048–1056` |
| S-13 | **Auto-create read-only link** | `CalendarDataService.validateCalendarData` calls `SlugManager.autoCreateReadOnlyLink` on every read if `publicViewId` missing | `CalendarDataService.js:86–97`, `SlugManager.js:46–49` |
| S-14 | **Timezone handling** | Recurrence expansion corrects UTC→local time (rrule returns UTC dates; code rebuilds with local wall-clock hours from original event); no explicit timezone stored | `NativeCalendar.js:704–714` |

---

## M — Theming / Color

| ID | Feature | Behavior details | Code ref |
|----|---------|-----------------|----------|
| M-01 | **Dark / Light / Auto theme** | Setting stored in `globalSettings.darkMode`; auto reads `prefers-color-scheme`; sets `data-theme` attribute on `<html>` | `app.js:611–628` |
| M-02 | **CSS variable theming** | `native.css` + `style.css` use `var(--bg)`, `var(--fg)`, `var(--border-color)`, `var(--bg-interactive-hover)` etc. | `native.css:1–84`, `style.css` |
| M-03 | **8-slot event palette** | Default palette: indigo / pink / salmon / green / orange / sky / gray / charcoal; passed as `colors` prop | `app.js:69–74`, `NativeCalendar.js:428` |
| M-04 | **Per-calendar custom colors** | Settings panel lets owner pick any color per slot via `<input type="color">`; stored in `calendar.options.colors`; synced to Firebase; all viewers see the same custom colors | `app.js:1523–1535`, `app.js:1595–1607` |
| M-05 | **Per-calendar type labels** | 8 text-label inputs in Settings mapped to event types; stored in `calendar.options.typeLabels`; migrated from legacy notes `Type N=Label` format | `app.js:1508–1521`, `app.js:1631–1692` |
| M-06 | **Dynamic CSS class injection** | `updateColorCSS()` writes `.e-color-N { background-color: ... }` into a `<style id="dynamic-color-styles">` element; keeps CSS in sync with live customizations | `app.js:1573–1593` |
| M-07 | **Reset colors** | "Reset colors" button in settings restores all 8 slots to default palette | `app.js:1549–1555` |
| M-08 | **Month-view event color** | Solid `backgroundColor: color` | `NativeCalendar.js:850–851` |
| M-09 | **Time-grid event color** | `borderLeftColor: color` + `backgroundColor: color + '20'` (20% opacity background) + `color: color` for text | `NativeCalendar.js:851` |
| M-10 | **Agenda event color dot** | 2×2 rounded-full dot with event's palette color | `NativeCalendar.js:825` |
| M-11 | **Year view top-colors strip** | Up to 4 event-color dots shown per mini-month card | `NativeCalendar.js:801` |
| M-12 | **Event tooltip on hover** | NOT IMPLEMENTED. No tooltip on event hover in any view. |  |

---

## Not Implemented / Partial / Divergent

| ID | Feature | Status | Notes | Code ref |
|----|---------|--------|-------|----------|
| X-01 | **"+N more" overflow in month cells** | NOT IMPLEMENTED | Month cells simply truncate/scroll; no click-to-expand overflow count | `MonthView.js:64–75` |
| X-02 | **All-day row in Day/Week views** | NOT IMPLEMENTED | All-day events placed at `top: 0` in time-grid columns rather than a dedicated sticky header strip | — |
| X-03 | **Multi-day / spanning events in Month** | PARTIAL | Multi-day events render only in the start-day cell, not as spanning bars | `NativeCalendar.js:737–739` |
| X-04 | **Recurring event edit scoping** | NOT IMPLEMENTED | No "Edit this occurrence / Edit all occurrences / Edit following" dialog; clicking a recurring instance opens the master event editor | `NativeCalendar.js:900–911` |
| X-05 | **Drag recurring instances** | DISABLED | `startDrag` explicitly returns early for `isRecurringInstance` | `NativeCalendar.js:920–922` |
| X-06 | **BYDAY recurrence option** | NOT IMPLEMENTED | Editor has no day-of-week picker (e.g. "every Mon/Wed"); only FREQ + INTERVAL + UNTIL | `EventEditor.js:44–70` |
| X-07 | **COUNT recurrence termination** | NOT IMPLEMENTED | Editor only shows UNTIL (date); no "Repeat N times" COUNT field | `EventEditor.js:66–70` |
| X-08 | **Top-edge resize** | NOT IMPLEMENTED | Only bottom-drag handle exists for resize | `TimeGridView.js:161` |
| X-09 | **Multi-cell selection / rubber-band** | NOT IMPLEMENTED | No drag-to-select across multiple cells for bulk create | — |
| X-10 | **Event tooltip on hover** | NOT IMPLEMENTED | No tooltip on mouse-over in any calendar view | — |
| X-11 | **Print view** | NOT IMPLEMENTED | No print stylesheet or print button | — |
| X-12 | **Event color filter in calendar view** | PARTIAL / BUG | `colorFilters` array toggled in search panel; but `getEventsForDate` and `processedEvents` do not consult `colorFilters`; filtering only works in the search results list | `app.js:133`, `NativeCalendar.js:737` |
| X-13 | **Rename/move calendar** | COMMENTED OUT | Code exists but is wrapped in an HTML comment | `index.html:1042–1061` |
| X-14 | **`applyGlobalSettingsAfterRemote`** | STUB | Function logs but does nothing (relevant for when calendar settings arrive post-async load) | `app.js:1458–1460` |
| X-15 | **`updateCustomViewInSchedule`** | STUB | Called when custom duration/unit change; currently a no-op (NativeCal receives changes via reactive props anyway) | `app.js:666–668` |
| X-16 | **`applyDefaultView`** | STUB | Called in some paths but is a no-op; logic is handled declaratively through `resolvedDefaultView` computed | `app.js:606–608` |
| X-17 | **Keyboard arrow navigation** | NOT IMPLEMENTED | No keyboard shortcuts to navigate prev/next/today or move focus between events | — |
| X-18 | **Event time-prefix in Month custom view** | NOT IMPLEMENTED | Custom-view event chips show title only, no time prefix (unlike MonthView which shows `h:mm a` prefix) | `NativeCalendar.js:296–299` |
| X-19 | **Agenda view — click event** | NOT IMPLEMENTED | Agenda event rows have no `@click` handler; cannot open popover from Agenda view | `NativeCalendar.js:263–273` |
| X-20 | **Agenda navigation step** | DIVERGENT | Prev/Next in Agenda steps 2 weeks (14 days); Syncfusion's standard Agenda next step is 1 month | `NativeCalendar.js:543, 551` |
| X-21 | **Event stacking — all columns equal width** | DIVERGENT | All columns get equal width fraction; real Tetris-optimal packing (where events could be wider if their column doesn't conflict) not implemented | `NativeCalendar.js:763–766` |

---

## Counts per category

| Category | Implemented | Partial / Stub | Not Implemented |
|----------|-------------|----------------|-----------------|
| V — Views | 17 | 0 | 0 |
| T — Toolbar | 16 | 0 | 0 |
| E — Event CRUD | 23 | 0 | 3 (E-16, E-22, event-from-agenda) |
| D — Direct Manipulation | 12 | 0 | 3 (D-13, D-14, D-15) |
| P — Panels & Overlays | 28 | 1 (P-22 commented) | 0 |
| K — Keyboard | 11 | 0 | 2 (K-12 arrows, K-14) |
| U — URL / Routing | 10 | 0 | 0 |
| S — Data / Persistence | 14 | 0 | 0 |
| M — Theming | 11 | 0 | 1 (M-12 tooltip) |
| **Totals** | **142** | **1** | **9** |
| **X — Not implemented / partial** | — | 21 items (see table above) | — |

---

## Shared files reused from `public/`

These files live outside `public/nativecal/` but are loaded by `nativecal/index.html` and count as implemented:

| File | What it provides |
|------|-----------------|
| `public/utils/utils.js` | `Utils.*`, `RecentCalendars`, `parseHumanWrittenCalendar` (chrono-node wrapper), `debounce`, `randomID`, `uuidv4`, `parseDate` |
| `public/models/Event.js` | `Event` model with field normalization |
| `public/models/Calendar.js` | `Calendar` model with `setEvents`, `import`, `defaultEvent` |
| `public/services/SlugManager.js` | `SlugManager` — read-only link creation, URL generation, viewer-safe URL building |
| `public/services/CalendarDataService.js` | Firebase Realtime DB CRUD, debounced sync, `_sanitizeForFirebase`, `findAndSubscribe` |
| `public/components/CalendarTitle.js` | Editable calendar title component |
| `public/components/NavigationDropdown.js` | Recents dropdown with pin/remove |
| `public/components/QuickAddButton.js` | Quick-add trigger button |
| `public/components/QuickAddDialog.js` | NL event creation dialog (chrono-node) |
| `public/components/ToastNotification.js` | Toast notification component |
| `public/components/Tooltip.js` | Tooltip wrapper component |
| `public/components/icons.js` | `Icon`, `CopyIcon`, `SettingsIcon`, etc. SVG icon components |
| `public/directives/clickOutside.js` | `v-click-outside` directive |
