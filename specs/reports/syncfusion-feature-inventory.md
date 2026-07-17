# Syncfusion Feature Inventory — PasteCal Reference Implementation

Exhaustive audit of every UI-reachable feature in the Syncfusion-based PasteCal app
(`public/index.html` + `public/app.js` + `public/components/` + `public/models/` + `public/services/`).
Excludes `public/nativecal/` (that is the reimplementation, not the reference).

**Audited files:**
- `public/index.html` (1147 lines) — Vue template, HTML structure
- `public/app.js` (2231 lines) — Vue app, Syncfusion Schedule setup, all methods
- `public/components/QuickAddDialog.js` — NL event creation dialog
- `public/components/NavigationDropdown.js` — Recent calendars dropdown
- `public/components/ToastNotification.js` — Toast system
- `public/components/CalendarTitle.js` — Editable title component
- `public/components/QuickAddButton.js` — Quick-add trigger button
- `public/models/Calendar.js` — Calendar data model
- `public/models/Event.js` — Event data model
- `public/services/CalendarDataService.js` — Firebase operations
- `public/services/SlugManager.js` — URL/slug management
- `public/utils/utils.js` — Shared utilities, RecentCalendars, NL parser
- `firebase.json` — Routing/rewrites

---

## V — Views

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| V1 | Day view | Toolbar view buttons / default-view setting | Standard Syncfusion Day view; time grid, one column per day | app.js:330 `scheduleObj.views = ['Day', ...]` |
| V2 | Week view | Toolbar view buttons / default-view setting | Standard 7-column week grid; is default target of jump-to-event | app.js:330, app.js:1527 |
| V3 | Month view | Toolbar view buttons / default-view setting / calendar default | Standard month grid with event overflow ("+N more"); fallback default when no other setting | app.js:330, app.js:941 |
| V4 | Custom multi-week/multi-month view | Toolbar view buttons / default-view setting | Interval view built from `option: 'Week'` or `option: 'Month'` with configurable `interval` (1–52 weeks or 1–24 months); display name is dynamic (e.g. "3 Months", "12 Weeks"); replaces 4th slot in view list | app.js:330–337, app.js:1050–1069 |
| V5 | Year view | Toolbar view buttons / default-view setting | Syncfusion Year view; dots on days with events, multi-color dots (up to 3) when multiple event types on same day | app.js:330, app.js:614–718 |
| V6 | Agenda view | Toolbar view buttons / default-view setting | Syncfusion Agenda view; event left-border colored by type (not background) | app.js:330, app.js:455–459 |
| V7 | View switching via toolbar | Click Syncfusion header buttons | Syncfusion built-in; fires `dataBound` on change | app.js:306–316 |
| V8 | View persistence (default view) | Settings panel (personal or calendar-level) | On load, `applyDefaultView()` clicks the relevant toolbar button; URL params override | app.js:939–1007 |
| V9 | URL-forced view on load | `?view=` or `?v=` query parameter | Switches to matching view before `appendTo`; does NOT activate `applyDefaultView` | app.js:354–427 |

### Custom view URL aliases (V4)
| URL param value | Maps to |
|----------------|---------|
| `d` / `day` | Day |
| `w` / `week` | Week |
| `m` / `month` | Month |
| `c` / `custom` | Custom view (with optional `&dur=N&unit=weeks\|months`) |
| `q` / `quarter` | Hardcoded 3-month custom view |
| `12w` / `12weeks` | Hardcoded 12-week custom view |
| `y` / `year` | Year |
| `a` / `agenda` | Agenda |

---

## T — Toolbar / Header Items

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| T1 | PasteCal logo / app name | Desktop topbar left | Clickable; opens/closes recents dropdown; hover also opens on non-touch devices (300 ms delay before close) | index.html:287–313, app.js:1538–1553 |
| T2 | Recents dropdown arrow | Desktop: chevron button next to logo | Toggles `showRecents`; same behavior as logo click | index.html:299–307 |
| T3 | Help button | Desktop topbar (icon button) / Mobile kebab menu | Opens/closes Help panel; closes all other panels first | index.html:320–330, app.js:1568–1578 |
| T4 | Search button | Desktop topbar (icon button) / Mobile kebab menu | Opens/closes Search panel; closes all other panels first; resets color filters on close | index.html:333–344, app.js:1589–1597 |
| T5 | Settings button | Desktop topbar (icon button) / Mobile kebab menu | Opens/closes Settings panel; triggers one-time `importTypeLabelsFromNotes` migration on first open | index.html:347–358, app.js:1697–1707 |
| T6 | Quick Add button | Desktop topbar (only for `canEdit` users) | Opens QuickAddDialog for NL event creation | index.html:361–363, components/QuickAddButton.js |
| T7 | Calendar title (desktop) | Desktop center section, click to edit | Inline editable when `!isReadOnly`; tooltip "Click to edit title"; Enter key commits; blur commits | index.html:373–410 |
| T8 | Calendar title (mobile) | Mobile row 1 center, click to edit | Same inline edit; auto-focuses on `editTitle=true`; also mobile `mobileTitleInput` ref | index.html:194–207 |
| T9 | Notes toggle button | Next to title (desktop), next to title (mobile) | Toggles Notes panel; closes all other panels first | index.html:199–206 (mobile), index.html:395–410 (desktop) |
| T10 | Share pill — existing calendar (desktop) | Right section, clickable pill showing `pastecal.com/<slug>` | Opens Share panel | index.html:458–481 |
| T11 | Share pill — view-only mode (desktop) | Right section, "View Only" badge | Opens Share panel; tooltip explains read-only status | index.html:431–453 |
| T12 | Share pill — loading state (desktop) | Right section | Shows "Loading..." text; not clickable | index.html:417–429 |
| T13 | Claim URL input + button (desktop) | Right section, only when `!isExisting` | Text input for slug + "Claim URL" button; triggers `create()` / `showClaimDialog` | index.html:485–519 |
| T14 | Claim URL input + button (mobile) | Mobile row 2, only when `!isExisting` | Same as T13 but mobile layout | index.html:260–272 |
| T15 | Share button (mobile) | Mobile row 1 right, only when `isExisting` | Opens Share panel | index.html:212–215 |
| T16 | Mobile kebab menu (`...`) | Mobile row 1 far right | Opens dropdown with: Search, Quick Add Event, Settings, Help | index.html:218–255 |
| T17 | Syncfusion built-in toolbar (today, prev/next, date range, view buttons) | Syncfusion calendar header | Syncfusion's own navigation; all standard EJ2 Schedule toolbar items enabled | app.js:303–598 (Schedule config) |
| T18 | Panel close button | Top-right X button inside any panel | Closes all open panels | index.html:527–533, app.js:1608–1628 |

---

## E — Event CRUD

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| E1 | Quick Add dialog (NL parsing) | Cmd/Ctrl+E shortcut / Quick Add button / Mobile kebab menu | Modal overlay; textarea input; live preview of parsed subject/start/end; Enter submits (no Shift); NL parser uses chrono-node v1.4.9; duration extraction (e.g. "for 1 hour", "for 90 minutes") | components/QuickAddDialog.js, utils/utils.js:233–295 |
| E2 | NL parsing — subject extraction | QuickAddDialog textarea | Text outside the date/time token + duration token becomes subject; default "Untitled Event" if empty | utils/utils.js:244–258 |
| E3 | NL parsing — duration shorthand | QuickAddDialog textarea | Regex `(\d+(?:\.\d+)?)\s*(hour\|hr\|minute\|min\|day)s?` after "for"/"in"; applied to end time if chrono found no end | utils/utils.js:265–293 |
| E4 | NL parsing — default duration | QuickAddDialog textarea | If no end and no duration found, 1 hour is added to start time | utils/utils.js:251–254 |
| E5 | NL parsing — forward-date mode | QuickAddDialog textarea | `forwardDate: true` option passed to chrono; dates without year resolve to next occurrence | utils/utils.js:234 |
| E6 | Quick create via cell click (Syncfusion) | Click empty calendar cell | Syncfusion built-in quick-create popup; subject input, save/more details buttons | Syncfusion EJ2 built-in; `scheduleObj.appendTo` |
| E7 | Full editor dialog | Double-click cell / "More Details" button / edit from quick-info | Syncfusion Editor popup; fields: Subject, Start Time, End Time, All Day checkbox, Recurrence, Description, Type/Color dropdown | app.js:463–595 |
| E8 | Editor — Subject field | Editor dialog | Free text; Syncfusion built-in Subject field |  |
| E9 | Editor — Start Time / End Time | Editor dialog | DateTime pickers; `strictMode = true`; format based on `resolveDateFormat()` + time format setting | app.js:474–489 |
| E10 | Editor — All Day checkbox | Editor dialog | Syncfusion built-in IsAllDay field | models/Event.js:17 |
| E11 | Editor — Recurrence editor | Editor dialog | Syncfusion built-in RecurrenceEditor; RRULE stored in `RecurrenceRule`; supported fields: FREQ (daily/weekly/monthly/yearly), INTERVAL, BYDAY, UNTIL/COUNT | models/Event.js:9–11, Calendar.js:14 |
| E12 | Editor — Description field | Editor dialog | Syncfusion built-in Description field; linkified in quick-info popup via MutationObserver | utils/utils.js:316–333 |
| E13 | Editor — Type/Color dropdown | Editor dialog (custom row inserted above description) | `DropDownButton` (Syncfusion SplitButtons) with 8 items; each item shows color swatch + type label; selecting sets `args.data.Type` (1–8) | app.js:510–598 |
| E14 | Type labels hint tooltip | Editor — type dropdown (desktop only, ≥768px) | "Customize labels in Settings" hint appended to dropdown popup; shown only when dropdown open and labels are still defaults | app.js:550–578 |
| E15 | Quick-info popover (event click) | Click existing event | Syncfusion built-in quick-info; shows subject, time, description (linkified), edit and delete buttons | utils/utils.js:316–333 |
| E16 | Delete event | Quick-info popover delete button / Editor delete button | Syncfusion built-in; fires `actionComplete` with `requestType: 'eventRemoved'`; syncs to Firebase | app.js:437–448 |
| E17 | Recurring event — edit scope | Editor dialog (Syncfusion built-in) | Syncfusion prompts: "Edit this event", "Edit following events", "Edit all events" when editing a recurring event | Syncfusion built-in |
| E18 | Recurring event — delete scope | Quick-info / Editor delete (Syncfusion built-in) | Same three-option prompt for delete | Syncfusion built-in |
| E19 | Event color rendering | All views | `eventRendered` callback sets `backgroundColor` from `COLORS[Type-1]`; in Agenda view sets `borderLeftColor` instead | app.js:452–460 |
| E20 | Year view dot colorization | Year view (custom post-render) | `dataBound` callback; up to 3 color dots per day cell when multiple event types; single dot for one type | app.js:614–718 |
| E21 | Event save trigger | Any CRUD action | `actionComplete` callback catches `eventCreated`, `eventChanged`, `eventRemoved`; calls `calendar.setEvents()` which debounce-syncs to Firebase (500 ms) | app.js:437–449, services/CalendarDataService.js:165 |
| E22 | Read-only mode (no editing) | `/view/<slug>` route | `scheduleObj.readonly = true`; all CRUD disabled | app.js:340 |
| E23 | Homepage draft (localStorage) | Homepage (`/`) | Before claiming, events saved to `localStorage["calendar"]`; loaded on next homepage visit; cleared after successful claim | app.js:753–763, app.js:1158–1177 |

---

## D — Direct Manipulation

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| D1 | Drag & drop events | Day / Week / Month views (non-touch) | `scheduleObj.allowDragAndDrop = !touchDevice`; disabled on touch devices | app.js:431–433 |
| D2 | Resize events | Day / Week views (non-touch) | `scheduleObj.allowResizing = !touchDevice`; disabled on touch devices | app.js:431–433 |
| D3 | Touch device detection | Mount | `'ontouchstart' in document.documentElement`; if true, disables drag & drop and resize globally | app.js:431 |
| D4 | Cell click → quick create | Any empty cell | Syncfusion built-in; opens quick-create popup with pre-filled time | Syncfusion built-in |
| D5 | Cell double-click → editor | Any empty cell | Syncfusion built-in; opens full editor | Syncfusion built-in |
| D6 | Select multiple cells | Click + drag on cells | Syncfusion built-in; creates event spanning selection | Syncfusion built-in |
| D7 | "+N more" overflow | Month view cell | Syncfusion built-in; shows overflow popup with hidden events | Syncfusion built-in |
| D8 | Extended hours toggle | Click on disabled hour header cells (`e-header-cells.e-disable-dates`) | Document click handler toggles `calendar.options.extended`; changes `scheduleObj.startHour` between "00:00" and user's `startHour` setting | app.js:744–749 |
| D9 | All-day row | Day / Week views | Syncfusion built-in all-day row; `IsAllDay` events rendered there | models/Event.js:17 |

---

## P — Panels & Overlays

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| P1 | Panel container | Opens when any panel is active | Single shared container; close button (×) closes all panels; panels are mutually exclusive | index.html:524–533, app.js:1564–1628 |
| P2 | Notes panel (edit mode) | Notes button (edit user only) | `<textarea>` bound to `calendar.options.notes`; saved via calendar watcher → Firebase debounce | index.html:535–543 |
| P3 | Notes panel (read-only mode) | Notes button (read-only user) | Renders `getReadOnlyNotes()`: HTML-escaped, URLs linkified, line breaks → `<br>` | index.html:540–543, app.js:1406–1428 |
| P4 | Search panel | Search button | Text input searches `event.title` (case-insensitive); results sorted newest-first; color filter row | index.html:545–583 |
| P5 | Search — text input | Search panel | Filters `calendar.events` by title substring; live on input | app.js:1450–1461 |
| P6 | Search — color/type filter | Search panel | Row of 8 color circles; click toggles `colorFilters[idx]`; filtered events hidden from schedule via Syncfusion DataManager `Query` with `Predicate` | index.html:571–581, app.js:1463–1503 |
| P7 | Search — jump to event | Click result in search list | Sets `scheduleObj.selectedDate` to event start; switches to Week view | app.js:1524–1528 |
| P8 | Help panel | Help button | Static FAQ content: 4 cards (share, privacy, mobile, multi-calendar), GitHub feedback link, maker credits | index.html:584–683 |
| P9 | Share panel — Edit Access section | Share button (edit mode only) | Shows `pastecal.com/<id>` URL; copy button (clipboard API with animated ✓ feedback); native share button (if `navigator.share` available) | index.html:692–723 |
| P10 | Share panel — View Only section | Share button | Shows `/view/<slug>` URL; copy + native share; "Customize URL" toggle | index.html:725–788 |
| P11 | Share panel — Customize read-only URL | "Customize URL" toggle in share panel | Input for new custom slug; calls `SlugManager.customizeReadOnlyLink()` → Firebase Cloud Function `createPublicLink` | index.html:769–788, app.js:1384–1394 |
| P12 | Share panel — Current View section | Share button | Auto-updating URL with `?date=YYYY-MM-DD&view=<view>` for current calendar state; updates every 100 ms via interval timer | index.html:791–823, app.js:1332–1357 |
| P13 | Share panel — Phone/Apps section | Share button | Shows ICS URLs: editable (`/<id>.ics`) and view-only (`/view/<slug>.ics`); copy buttons | index.html:825–870 |
| P14 | Settings panel — Personal Settings | Settings button | Two-column layout (desktop); personal settings column | index.html:879–980 |
| P15 | Settings panel — Calendar Settings | Settings button | Calendar-specific settings for current calendar | index.html:982–1082 |
| P16 | Recents dropdown | Logo click / logo hover (desktop) | Lists recent calendars (up to 10 unpinned + all pinned); shows title + slug; pin/remove controls; "Home [New Calendar]" link; empty state message | index.html:173–313, components/NavigationDropdown.js |
| P17 | Recents — pin/unpin | Star button per recent entry | Toggles `item.pinned`; pinned items sorted to top; stored in `localStorage["recentCalendars"]` | components/NavigationDropdown.js:36–57, utils/utils.js:130–133 |
| P18 | Recents — remove entry | × button per recent entry | Removes from list; updates localStorage | components/NavigationDropdown.js:49–57 |
| P19 | Claim URL dialog (modal) | "Claim" button when `!userHasEditedSlug` | Modal with slug input; Enter key or "Claim URL" button calls `confirmClaim()`; shows auto-generated slug for review | index.html:1090–1134, app.js:1209–1223 |
| P20 | Toast notifications | Various triggers (create, copy failure, etc.) | Bottom-center overlay; 3 types: success/error/info; auto-dismisses after 3 s; manual ×; animated entrance/exit | components/ToastNotification.js |
| P21 | Debug panel | `debug: true` (code toggle only) | Shows raw `syncFusionEvents` and `calendar` JSON | index.html:1136–1137 |

---

## K — Keyboard Shortcuts

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| K1 | Quick Add dialog open | `Cmd/Ctrl+E` | Globally registered `keydown` on `window`; opens QuickAddDialog | app.js:766–774, components/QuickAddDialog.js:120–124 |
| K2 | Quick Add dialog close | `Escape` (while dialog visible) | `keydown` handler in QuickAddDialog; closes dialog | components/QuickAddDialog.js:125–128 |
| K3 | Quick Add — submit on Enter | `Enter` in textarea (no Shift) | `@keydown.enter.prevent` calls `createEvent()`; Shift+Enter would allow newline (but blocked by prevent) | components/QuickAddDialog.js:15, :111–115 |
| K4 | Claim dialog — submit on Enter | `@keyup.enter` on slug input | Calls `create()` | index.html:264, index.html:1118 |
| K5 | Title edit — commit on Enter | `@enter` on CalendarTitle | Calls `setTitle($event)` / `editTitle = false` | index.html:197, :378 |
| K6 | Syncfusion built-in keyboard navigation | `allowKeyboardInteraction` (enabled by default) | EJ2 Schedule includes: Tab/Shift+Tab between cells, Delete to remove events, Enter to open editor, arrow keys for date navigation | Syncfusion EJ2 built-in (not explicitly disabled) |

---

## U — URL / Routing Behaviors

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| U1 | Homepage (`/`) | Direct navigation | No slug; generates random 8-char ID; loads/saves to `localStorage["calendar"]`; Syncfusion schedule still active | app.js:44–60, app.js:296–301 |
| U2 | Calendar edit route (`/<slug>`) | Direct navigation | Slug parsed; Firebase `findAndSubscribe`; renders editable calendar | app.js:268–294 |
| U3 | Read-only route (`/view/<slug>`) | Direct navigation | `isReadOnly = true`; Firebase `lookupCalendar` function → `subscribe_readonly`; editable URL never exposed | app.js:213–267 |
| U4 | Auto-redirect to `/view/` | `/view/<slug>` slug is actually editable | `findAndSubscribe` detects `isReadOnly=true` → `window.location.href = /view/<slug>` | services/CalendarDataService.js:117–120 |
| U5 | `?native=1` redirect | Query param on any route | Inline script in `<head>` redirects to `/nativecal<path><params>` before page loads | index.html:17–29 |
| U6 | `?d=` / `?date=` param | URL on load | Sets `scheduleObj.selectedDate`; accepts YYYY-MM-DD or YYYYMMDD or YY-MM-DD | app.js:347–351, utils/utils.js:62–73 |
| U7 | `?v=` / `?view=` param | URL on load | Sets initial view; suppresses `applyDefaultView` | app.js:354–427 |
| U8 | `?dur=` + `?unit=` params | URL on load (with `view=custom`) | Overrides custom view duration/unit for that session | app.js:381–406 |
| U9 | Share — current view URL | Share panel → Current View | Generates `?date=YYYY-MM-DD&view=<view>` with live update every 100 ms | app.js:1332–1357 |
| U10 | ICS export — editable | `/<id>.ics` | Firebase hosting rewrite: `/**/*.ics` → Cloud Function `generateICSV2` | firebase.json:5 |
| U11 | ICS export — view-only | `/view/<slug>.ics` | Same rewrite; function receives slug, returns ICS | firebase.json:5 |
| U12 | Case-insensitive slug lookup | Any route | `lookupCalendar` Cloud Function handles case normalization; client normalizes to lowercase (`normalizeSlug`) | services/CalendarDataService.js:44, services/SlugManager.js:5 |
| U13 | Slug validation | Claim / URL parse | Must match `/^[a-zA-Z0-9_\-]+$/` and `length < 40`; else nulled to homepage | app.js:52–58 |
| U14 | `?local` localhost emulator | localhost only | Enables Firebase Functions emulator on port 5001 | index.html:113–115 |
| U15 | `?no-analytics` | Any URL | Disables Google Tag Manager loading | index.html:70–82 |
| U16 | `/nativecal/**` routes | Firebase routing | All requests under `/nativecal/` served `nativecal/index.html` | firebase.json:8 |

---

## S — Settings & Persistence

### Personal settings (device-level, `localStorage["pastecal_global_settings"]`)

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| S1 | First day of week | Settings → Personal | Select: Sunday (0) or Monday (1); applied to `scheduleObj.firstDayOfWeek` | index.html:888–894, app.js:1858 |
| S2 | Time format | Settings → Personal | Select: 12-hour / 24-hour; applied to `scheduleObj.timeFormat` and editor datetime pickers | index.html:896–902, app.js:1861 |
| S3 | Date format | Settings → Personal | Select: Auto (browser locale) / US (1/7/26) / ISO (2026-01-07) / European (07/01/2026); applied to editor datetime pickers via `resolveDateFormat()` | index.html:904–912, app.js:1652–1668 |
| S4 | Personal default view | Settings → Personal | Select: Day / Week / Month / Custom / Year / Agenda; Custom sub-panel with duration (1–52 weeks, 1–24 months) + unit | index.html:916–943, app.js:939–1007 |
| S5 | Custom view duration (personal) | Settings → Personal → Custom sub-panel | Number input 1–52 (weeks) or 1–24 (months) | index.html:932–941 |
| S6 | Custom view unit (personal) | Settings → Personal → Custom sub-panel | Select: Weeks / Months | index.html:937–940 |
| S7 | Start hour | Settings → Personal | Select: 12 AM / 5 AM / 6 AM / 7 AM / 8 AM / 9 AM; applied to `scheduleObj.startHour` | index.html:946–956, app.js:1869 |
| S8 | Theme / dark mode | Settings → Personal | Select: Auto (System) / Light / Dark; swaps Syncfusion CSS bundles AND `data-theme` attribute; OS preference listener for Auto | index.html:962–978, app.js:1011–1034 |
| S9 | Auto-detect locale settings | First visit (no saved settings) | Detects 12/24h from `Intl.DateTimeFormat`; detects first-day-of-week from `Intl.Locale.getWeekInfo()` or region/language lookup table | app.js:1732–1816 |
| S10 | localStorage key: `pastecal_global_settings` | Saved on any personal setting change | JSON object with keys: `firstDayOfWeek`, `timeFormat`, `dateFormat`, `defaultView`, `customViewDuration`, `customViewUnit`, `startHour`, `darkMode`, `autoDetectedFromLocale` | app.js:1819 |
| S11 | localStorage key: `recentCalendars` | Updated on calendar visit | Array of `{id, title, pinned, lastVisited}`; max 10 unpinned | utils/utils.js:99–145 |
| S12 | localStorage key: `calendar` | Homepage draft saves | Full calendar JSON for homepage unsaved draft | app.js:1171 |

### Calendar-level settings (`calendar.options.*`, persisted in Firebase)

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| S13 | Calendar default view | Settings → Calendar Settings | Select: Auto / Day / Week / Month / Custom / Year / Agenda; overrides personal default for all viewers | index.html:1017–1049 |
| S14 | Custom view duration (calendar) | Settings → Calendar Settings → Custom sub-panel | Number input (1–52 weeks or 1–24 months) | index.html:1039–1048 |
| S15 | Custom view unit (calendar) | Settings → Calendar Settings → Custom sub-panel | Select: Weeks / Months | index.html:1042–1045 |
| S16 | Extended hours | Settings → Calendar Settings → checkbox | Shows 12 AM–5 AM slot in Day/Week views; stored in `calendar.options.extended`; changes `scheduleObj.startHour` to "00:00" | index.html:1053–1057, app.js:744–749 |
| S17 | Event color labels (type 1–8) | Settings → Calendar Settings | 8 rows; each row: color picker (hidden `<input type="color">` over colored circle) + text label input | index.html:991–1013 |
| S18 | Custom event colors | Color picker in settings | Updates `calendar.options.colors[]`; updates dynamic CSS (`.e-color-N`); shared across all viewers | app.js:1948–2018 |
| S19 | Reset all colors | "Reset colors" button (shown if any color customized) | Resets all 8 colors to defaults | index.html:992–995, app.js:1974–1980 |
| S20 | Event type label text | Label input in settings | Max 70 chars; stored in `calendar.options.typeLabels[]`; shown in type dropdown in editor | app.js:1933–1946 |
| S21 | Notes (`calendar.options.notes`) | Notes panel | Free text; stored in calendar options; debounce-synced to Firebase | index.html:536–538 |
| S22 | Public view ID (`calendar.options.publicViewId`) | Auto-created on first Firebase save | Random slug for `/view/` route; stored in calendar options | services/CalendarDataService.js:90, services/SlugManager.js:20–33 |
| S23 | Priority: calendar default view > personal default view | View activation on load | Calendar's `options.defaultView` (if set) takes precedence in `applyDefaultView`; personal setting is fallback | app.js:941 |

---

## M — Miscellaneous Affordances

| ID | Feature | Trigger/Surface | Behavior details | Code ref |
|----|---------|----------------|-----------------|----------|
| M1 | Tooltips | Hover over toolbar buttons (desktop only) | `<custom-tooltip>` Vue component; content slots with "Show Help", "Search Events", "Settings", "Toggle Notes", "Click to edit title" text | index.html:320–358, components/Tooltip.js |
| M2 | Toast — Calendar created | After successful claim | `showToast('Calendar created!', 'success')`; 3 s auto-dismiss | app.js:1255 |
| M3 | Toast — Copy failure | Clipboard API error | `showToast('Failed to copy link', 'error')` | app.js:2143 |
| M4 | Toast — Nothing to copy | Copy with no URL | `showToast('Nothing to copy', 'error')` | app.js:2122 |
| M5 | Copy button animation | Share panel copy buttons | Button changes to green "✓ Copied!" for 1.5 s then reverts | app.js:2119–2144 |
| M6 | Native OS share | Share buttons (if `navigator.share` available) | `navigator.share()` for editable URL, view-only URL, and current view URL | app.js:1681–1694 |
| M7 | Loading state | App mount → Firebase response | `isLoading: true` hides desktop title area and shows "Loading..." share pill | index.html:417–429, index.html:371 |
| M8 | Error alerts | Various validation failures | Native `alert()` for: URL taken, invalid slug, calendar not found, view-but-not-shared state | app.js:1248, :1280, :1294 |
| M9 | Month-start date header marking | Month view dataBound | Adds `month-start` CSS class to date headers containing a space (e.g., "Jul 1") | app.js:600–611 |
| M10 | Description linkification | Quick-info popover (event click) | MutationObserver watches `.e-event-popup .e-description-details`; converts URLs + emails to `<a>` tags | utils/utils.js:316–333 |
| M11 | Syncfusion EJ2 license | Page load | License key registered via `ej.base.registerLicense()` | index.html:111 |
| M12 | Self-test suite | localhost only | `/selftest.js` loaded only on localhost hostnames | index.html:156–163 |
| M13 | GTM / Analytics | Page load | Google Tag Manager; disabled by `?no-analytics` or `window.__TEST__` | index.html:68–82 |
| M14 | PWA manifest | `site.webmanifest` | Standard PWA manifest linked | index.html:57 |
| M15 | App mounted event | After Vue mount | `CustomEvent('app:mounted')` dispatched + `window.__appMounted = true` | app.js:2173–2178 |
| M16 | Firebase live sync for collaborators | Any calendar data change | Firebase Realtime Database `.on('value')` subscription; all subscribers receive changes in real time; no explicit "who else is editing" indicator | services/CalendarDataService.js:29–67 |
| M17 | Debounced Firebase save | Any calendar mutation | 500 ms debounce on all writes; ensures rapid edits (e.g. typing in notes) don't flood Firebase | services/CalendarDataService.js:165 |
| M18 | Rename/move calendar (commented out) | Settings → Calendar Settings → Danger Zone (hidden) | Code exists but is commented out; would copy calendar to new slug | index.html:1060–1079 |
| M19 | `v-click-outside` directive | Recents dropdown, mobile menu | Custom Vue directive closes dropdowns when clicking outside | directives/clickOutside.js, app.js:41 |
| M20 | Homepage sample event | Homepage on first load | If `localStorage["calendar"]` is empty, creates one "Sample event" at noon today | app.js:752–763 |
| M21 | Adaptive UI disabled | Schedule config | `scheduleObj.enableAdaptiveUI = false`; Syncfusion's mobile-adaptive toolbar suppressed in favor of custom mobile header | app.js:338 |
| M22 | Slug normalization on read | Route parsing | `SlugManager.normalizeSlug(slug)` → lowercase | services/SlugManager.js:4–6, app.js:54 |
| M23 | Calendar auto-create read-only link | On Firebase data load | `validateCalendarData()` calls `SlugManager.autoCreateReadOnlyLink()` if no `publicViewId` exists | services/CalendarDataService.js:90 |
| M24 | `style.css` theme variables | CSS file | `data-theme="dark"` / `"light"` on `<html>` switches CSS custom properties for colors, backgrounds; Syncfusion CSS swap is separate | index.html:89, app.js:1022 |
| M25 | `enableAdaptiveUI` = false | Syncfusion config | Prevents Syncfusion from rendering its own mobile-friendly toolbar which would conflict with custom mobile header | app.js:338 |

---

## Syncfusion Schedule Configuration Properties (explicit in code)

| Property | Value | User-visible effect |
|---------|-------|-------------------|
| `views` | `['Day','Week','Month', customViewConfig, 'Year','Agenda']` | 6-view tab bar |
| `enableAdaptiveUI` | `false` | Custom mobile header used instead |
| `readonly` | `isReadOnly` | Disables all editing in view-only mode |
| `allowDragAndDrop` | `!touchDevice` | D&D off on touch |
| `allowResizing` | `!touchDevice` | Resize off on touch |
| `startHour` | `globalSettings.startHour` or `"00:00"` (extended) | First visible time slot |
| `timeFormat` | `'hh:mm a'` or `'HH:mm'` | 12/24h labels |
| `firstDayOfWeek` | `0` or `1` | Sun/Mon week start |
| `eventSettings.dataSource` | `DataManager(syncFusionEvents)` | Events array |
| `eventSettings.query` | Predicate based on color filters | Type filtering |
| `actionComplete` | Custom handler | Saves on CRUD |
| `eventRendered` | Custom color handler | Type-based coloring |
| `popupOpen` | Custom handler for `Editor` type | Injects Type dropdown + date format |
| `dataBound` | Custom handler | Month-start markers + Year view dots |
| `selectedDate` | From `?date=` param | Initial date |
| `currentView` | From `?view=` param | Initial view |
| `allowKeyboardInteraction` | `true` (default, not overridden) | Syncfusion keyboard nav enabled |

---

## Count Summary

| Category | Count |
|---------|-------|
| V — Views | 9 (+ 8 URL aliases) |
| T — Toolbar / Header | 18 |
| E — Event CRUD | 23 |
| D — Direct Manipulation | 9 |
| P — Panels & Overlays | 21 |
| K — Keyboard Shortcuts | 6 |
| U — URL / Routing | 16 |
| S — Settings / Persistence | 23 |
| M — Miscellaneous | 25 |
| **Total** | **150** |

---

## Notable Items for Reimplementation

1. **Type/Color system is 8-slot, 1-based** — `Type` field is an integer 1–8; `COLORS[Type-1]` maps it; types are calendar-shared (stored in Firebase) not per-user.
2. **Two distinct localStorage namespaces** — `pastecal_global_settings` (personal/device) vs. `calendar.options.*` (Firebase-synced, shared). Settings panel is split into two columns reflecting this.
3. **Extended hours is a per-calendar flag** — `calendar.options.extended`, not personal — it appears as "Show extended hours (12-4 AM)" in calendar settings and is shared with all viewers.
4. **Custom view is dynamic** — The 4th view slot is rebuilt dynamically; its `displayName` (e.g., "3 Months") is what Syncfusion uses as the view identifier, including for URL share links.
5. **Read-only link auto-creation** — Every editable calendar automatically gets a `/view/<slug>` link created by Cloud Function on first Firebase load; the slug is stored in `calendar.options.publicViewId`.
6. **NL parser (Quick Add)** — Uses chrono-node v1.4.9 with `forwardDate: true`; separate duration regex handles "for N hours/minutes/days"; default 1h if no end/duration found.
7. **Linkification in description** — MutationObserver on `.e-event-popup .e-description-details`; not a Vue template, it's DOM mutation-based.
8. **Claim intervention dialog** — Only shown if user has NOT manually edited the slug (i.e., auto-generated 8-char IDs trigger the "name your calendar" review modal).
9. **Touch devices get no drag/resize** — `ontouchstart` detection at mount; not a setting, just hardcoded behavior.
10. **Syncfusion EJ2 version 23.2.6** — Loaded from CDN with a registered license key.
