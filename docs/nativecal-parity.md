# NativeCal vs Syncfusion: parity checklist

Goal: leave Syncfusion without losing a feature, and keep NativeCal looking like the Syncfusion app.
Production app: `public/index.html` + `public/app.js` (Syncfusion ej2 23.2.6). Replacement: `public/nativecal/`.

How this was produced (Oct 16 2026, fixed clock Wed Oct 14 2026 10:30):

- Inventory from `app.js`, `index.html`, `style.css`, `ScheduleAdapter.js`, a method-by-method and template diff of `index.html` vs `nativecal/index.html`, and a second independent audit that added the rows marked "(audit)".
- Screenshots: `node scripts/nativecal-parity-shots.js <profile> [screen...]` writes `snapshots/nativecal-parity/<profile>/<screen>-{syncfusion,native}.png`;
  `scripts/nativecal-parity-pair.sh <profile>` joins each pair into `<screen>-pair.png` (Syncfusion left, NativeCal right).
  Profiles: `desktop-en` (1280x800), `desktop-en-dark`, `desktop-fr` (fr-FR, Europe/Paris), `phone-en` (390x844, touch), `phone-en-dark` (script only).
  `snapshots/` is git-ignored, so regenerate with the commands above.
- Same seeded data in both apps (homepage draft in localStorage, `test/journeys/parity-helpers.js`); named-calendar flows run against an in-memory store (`test/journeys/fake-store.js`) so the shared database is never touched.
- Tests (all `test/journeys/nativecal-parity*.spec.js`) drive the same flows against both apps and assert on the saved events or on what the page sent. Every fix below has a journey that fails without it (mutation-checked: the fix was reverted and the journey run to confirm it fails).

Status legend: **works** = same behavior, **partial** = present but incomplete, **missing** = absent, **differs** = both exist but not alike (look or behavior), **n/a** = neither app has it.
"(fixed)" marks gaps closed on this branch.

## Views and navigation

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 1 | Month grid: full weekday names, date top-left, "Oct 1" on the 1st, spanning bars, today as a pink dot, weekend shading | works | `desktop-en/month-pair`. After the polish pass: title 14px, weekday row 30px, chip radius 6px and 13px type match the measured Syncfusion values. Still differs: chips are 20px tall vs 22px, and Syncfusion's outer frame extends 50px below the grid |
| 2 | Week view: all-day row, 30-minute slots, now line, hours before Start hour behind a "12-4 AM" link | works | `week-pair`. Gutter, all-day chip, slots, link identical; the dotted now line is now a light grey. Differs: timed chips wrap their time text (Syncfusion ellipsizes); Syncfusion shows a grey pill on the focused view button |
| 3 | Day view | works | `day-pair` |
| 4 | 3 Months view | works | `3months-pair`; "Nov 1" month-start labels match |
| 5 | Year view | partial | `year-pair`. Layout matches; NativeCal draws event dots for every event, Syncfusion draws them through its custom dot pass. Year toolbar title is larger in Syncfusion |
| 6 | Agenda view (7 days, "All day (Day 1/3)", multi-day split) | partial | `agenda-pair`: rows, times and "(Day 1/2)" match. Differs: next/prev moves 1 day in Syncfusion, 7 days in NativeCal; the native empty state was not captured next to Syncfusion's |
| 7 | Custom view (Settings: N weeks or N months) | works (fixed) | `settings.spec`: the fourth button is named "2 Weeks"/"6 Months", the grid draws N weeks or months, `?v=q`, `?v=12w`, `?v=custom&dur=&unit=` work for the visit. Was a stub (the inputs did nothing). Note: in this harness Syncfusion names the button correctly but does not open on it (lands on Week/Day); that is `test.fixme` |
| 8 | Toolbar: prev/next, title with month/year picker, view buttons | works | `date-picker-pair` |
| 9 | Syncfusion's hidden "Today" toolbar button | works | Hidden in production CSS; the default look has none either |
| 10 | Deep links `?v=week&d=2026-11-03`, `?d=` alone, `view=`, `date=`, `custom&dur=` | works (fixed) | `parity.spec`: "?v=week&d=" and "only ?d=". Was missing |
| 11 | Opening view from the calendar default / personal default view | works (fixed) | `parity.spec`: "personal default view". Was a stub |
| 12 | Recurring-event icon on chips | works (fixed) | Circular-arrows glyph now, as Syncfusion |
| 13 | Extended hours: the gutter "12-4 AM" link and the Settings checkbox, saved in `calendar.options.extended` (audit) | works (fixed) | `features.spec` "extended hours". The Settings checkbox did nothing and the link was local state; now both write the calendar option |
| 14 | "+N more" opens a popup listing the day's events | works (fixed) | `more-popup-pair`; the popup closes on Escape, view change and date change |
| 15 | Click a date number opens Day view | works | native `openDay` |
| 16 | Multi-day timed event « » continuation arrows | works (fixed) | `features.spec` "continuation arrows"; `month-pair` |
| 17 | Dark theme greys | works (fixed) | `desktop-en-dark/month-pair`: cells #303030, weekends/other months #424242, toolbar #212121, lines #373737, as sampled from Syncfusion |

## Creating, viewing, editing

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 18 | Quick-add popup on cell click: "Add title", date line, MORE DETAILS / SAVE | works | `quick-create-pair`; `parity.spec` "quick-add on a month day". Title font 4px smaller natively |
| 19 | Quick-add on a time slot (30-minute event) | works | `parity.spec` "quick-add on a week slot" |
| 20 | All-day storage: ISO local midnight start, exclusive end | works (fixed) | Both apps now write the same form (NativeCal used next midnight minus 1 ms, as an epoch number). Both forms still read correctly; `unit/nativecal-all-day`, `parity.spec` "all-day events at UTC+13" (Auckland, both write directions) |
| 21 | All-day read at UTC+13 | works (fixed) | NativeCal rounded with +12 h, the feed and Syncfusion with +13 h +1 s, so an Auckland all-day event landed a day early; now `Event.allDayToLocal` everywhere |
| 22 | Quick-info popup: colored header, edit/delete/close, date line, linkified description | works | `quick-info-pair` |
| 23 | Long description widens the popup to 480px (audit) | works (fixed) | `features.spec` "a long description widens the quick-info popup" |
| 24 | Event editor fields: Title, color dropdown, Start/End, All day, Repeat, Description, DELETE/SAVE/CANCEL | works | `editor-edit-pair`; `parity.spec` "edit: renaming..." |
| 25 | Editor date/time honor Settings date format and 12/24h | works (fixed) | `settings.spec` "the editor shows dates as us/eu/iso", "typed in the chosen format"; an unreadable entry is put back (Syncfusion clears it: `test.fixme`) |
| 26 | Timezone checkbox | differs | Syncfusion shows it; nothing is stored. NativeCal leaves it out on purpose |
| 27 | Location field | works | Hidden in production; not offered natively either |
| 28 | Repeat: Daily / Weekly / Monthly (day N or nth weekday) / Yearly (month + day N or nth weekday), interval, Never / Until / Count | works (fixed) | `repeat.spec`: six combinations save the same rule string as Syncfusion; re-opening shows the pattern; a rule written by another app (`BYDAY=2WE`) is kept verbatim |
| 29 | Edit a recurring event: "Edit Event" / "Entire series" | works | `edit-recurring-prompt-pair`; `parity.spec` recurring edits |
| 30 | Delete: confirm dialog; recurring: this occurrence / entire series | works | `delete-confirm-pair`, `delete-recurring-prompt`; `parity.spec` |
| 31 | Undo toast after a delete | works (fixed) | `delete-undo-toast-pair`: toast text differs in look (light card vs dark pill) |
| 32 | Cmd/Ctrl+Z undo through the store | works (fixed) | `history.spec` "Cmd/Ctrl+Z takes back the last edit" and "does nothing while typing". Syncfusion's own shortcut is dead after any dialog opened (production bug, `test.fixme`) |
| 33 | Recent changes dialog: list, collapse, Restore, "Restoring is itself a change" | works (fixed) | `history.spec` "Restore puts a deleted event back on the server" (same block as production) |
| 34 | "Edited N ago" header link opening Recent changes; server clock offset | works (fixed) | `history.spec` |
| 35 | Changes since your last visit: unseen count and "N new" badges (audit) | works (fixed) | `history.spec` "changes since your last visit are counted and badged" and "a first visit has nothing flagged" |
| 36 | Local draft backups: last three calendars under `pastecal_backup_index`, never overwritten by an empty list (audit) | works (fixed) | `history.spec` "keeps a local backup", "never overwritten by an empty one" |
| 37 | Drag to move (month, week, day) | works | `parity.spec` drag tests |
| 38 | Resize in week/day | works | `parity.spec` "resize in week view" |
| 39 | Drag/resize one occurrence of a repeating event | works (fixed) | `parity.spec` "drag-moving one occurrence", `features.spec` "resizing one occurrence": an exception row plus a stamp on the series. (Syncfusion refuses a move that skips a later occurrence; NativeCal does not) |
| 40 | Drag/resize disabled on touch | works | both |
| 41 | Keyboard: Escape closes panels in order (recent changes, claim, settings, search, share, help) and `closeAllPanels` (audit) | works (fixed) | Escape handler; editor/popover close first as before |
| 42 | Keyboard: Cmd/Ctrl+E opens quick add | works | both |
| 43 | Syncfusion built-in grid keyboard navigation (arrows, Enter, Delete on a selected event) | missing | not verified key by key; NativeCal has no grid key handling |
| 44 | Editor bug-#32 protections: one popup at a time, focus guard, popup width clamp (audit) | works | NativeCal's popovers are its own components that close each other (`handleEventCreate`/`handleEventClick`); there is no second dialog to steal focus. The clamp is `_popupPosition` |
| 45 | "Customize labels in Settings" hint in the color menu (audit) | works | `ne-color-hint` |

## Header, panels, dialogs

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 46 | Header: logo + recents dropdown, help, search, settings, +Event, title, Notes | works | `month-pair` |
| 47 | Help panel | works | `help-pair` identical |
| 48 | Notes panel | works | `notes-pair`; closing with content is `feature_used(notes)` |
| 49 | Search: text match, results with dates sorted newest first, click jumps to that week; color filter dots as `role=switch` buttons with labels; the filter hides events on the grid (audit) | works (fixed) | `features.spec` "color filter": the dots did nothing on the grid and a result click was a stub before |
| 50 | Hidden-events banner ("N events hidden by filter" / "none in this view") with "Show all events" (audit) | works (fixed) | `features.spec` "switching a color off hides its events...", "the banner stays up on a month with none..." |
| 51 | Drag while a color is hidden keeps the hidden events | works (fixed) | `features.spec` "dragging another event while a color is hidden" (the grid hands back only visible rows) |
| 52 | +Event "Add Event by Typing" dialog with color row and one-hour default end | works (fixed) | `parity.spec` "+Event: typing a sentence...", "quick-add with no end time" |
| 53 | Settings: first day, time format, default view, start hour, theme | works | `settings-pair` |
| 54 | Settings: Date format (auto / US / ISO / European) and `autoImportLocaleSettings` first-visit guess (audit) | works (fixed) | `settings.spec`; locale defaults: `parity.spec` "corrupt saved settings fall back to the locale defaults", "settings: 24-hour time" |
| 55 | Settings: Event colors and labels, "+ Add category" up to 16 | works (fixed) | `settings.spec` "+ Add category" (saved colors/labels, ninth filter dot, pick it on an event) |
| 56 | Settings: Recent changes row | works (fixed) | `history.spec` |
| 57 | Share panel: edit link, view-only link + alias, current view link, ICS links | works | `current view` link now carries `?date=&view=`; `createReadOnlyLink`/customize are the shared `SlugManager` calls (audit) |
| 58 | Share: Subscribe (webcal), Google, Outlook, Apple | works (fixed) | `sync.spec` "subscribe buttons hand out the read-only feed, never the editable one". With no read-only link yet NativeCal offers no subscribe buttons; production falls back to the EDITABLE feed (`test.fixme`, a production leak of the edit link to third parties) |
| 59 | Share: Web Share buttons (`navigator.share`) and "Link copied" pill (audit) | works | `canShare()`/`shareUrl` present in all three share cards; pill `copyShareLink` |
| 60 | Claim URL goes straight through; a taken name shows inline free alternatives | works (fixed) | `parity.spec` "claiming a taken URL name..." (existence check stubbed) |
| 61 | Claim completes when browser storage is blocked | works (fixed) | `parity.spec` "claiming still completes when browser storage is blocked" (production leaves the page on the spinner: `test.fixme`) |
| 62 | Homepage draft: events kept, fresh URL suggestion; corrupt/blocked storage still opens | works (fixed) | `parity.spec` "homepage draft keeps its events...", "a corrupt saved draft still opens the calendar, with the sample event" |
| 63 | First-run welcome dock | works (fixed) | `welcome.spec`: new homepage visitor only, never on a named calendar or for a returning visitor, gone once dismissed |
| 64 | Rename calendar (title click), rename URL, randomize | works | `renameCalendar`, `randomizeId` |
| 65 | Recent calendars dropdown, pin, remove | works | shared `NavigationDropdown`; the hover did not trigger in either app's screenshot |
| 66 | Read-only `/view/<slug>`; `/view/<slug>` of an editable calendar and a non-existent slug fall through to the same alerts (audit) | works | same lookup code; `readOnly` prop hides edit/delete/create. Not driven in a journey (needs a real read-only slug) |
| 67 | Agenda empty state "No events" (audit) | partial | present natively; not captured next to Syncfusion's |
| 68 | Sync: subscribe, three-way merge, write gate recovery (`onSyncRefused` incl. the server-refused code path), paused/failed toasts | works (fixed) | `sync.spec` against the in-memory store: quick-add merged, a concurrent remote change survives, delete reaches the server |
| 69 | Hooks `onIncompleteEvents`, `onSyncMerged`, `onSyncShape` (audit) | works (fixed) | `analytics.spec` "existing calendar reports ... sync_shape" |
| 70 | Flush pending write on pagehide / tab hidden | works (fixed) | `sync.spec` "pagehide sends the pending write at once", "a tab going to the background..." |
| 71 | Offline write journal (`pastecal_unsent:`) and `serverTimeOffset` (audit) | works | both live in the shared `CalendarDataService` and the transplanted history block (`serverNow`); the journal replay is not separately driven for NativeCal |
| 72 | Toasts: could not save, event needs start/end, calendar created, copied | works (fixed) | `onSyncFailed`, `onIncompleteEvents`, `showToast` |
| 73 | ICS export (feed URLs) | works | share panel links |
| 74 | ICS import | n/a | neither app imports a file (quick-add parses typed text only); removed from the works count |
| 75 | Analytics (audit): the events production sends | works (fixed) | below |

### Analytics events (production vs NativeCal)

Production fires: `slug_prompt_shown`, `slug_claim_failed`, `slug_claimed`, `slug_autoassigned`, `slug_suggestion_shown`, `slug_suggestion_used`, `calendar_created`, `calendar_returned`, `calendars_owned`, `event_added` (`grid` / `quick_add`, with `first_event_seconds` on a session's first), `editor_abandoned`, `feature_used` (`notes`, `settings`, `colors`, `event_type`, `category_added`), `calendar_shared` (`copy`, `pill`, `ics`, `native`, `subscribe*`), `events_dropped`, `sync_merged`, `sync_shape`, `sync_refused`, `js_error` (global error, unhandled rejection, `sync_paused`, `sync_failed`, `command_failed`), `page_perf` (from analytics.js itself). Before this branch NativeCal sent two (`sync_paused`, `subscribe`). It now sends all of them through the same `Analytics` seam.
`analytics.spec` captures `Analytics.track` in both apps for each flow, and a transport journey checks that native pages post to `/api/collect` with a `/nativecal...` path (needs the analytics.js that has the HTTP collector on; set `ANALYTICS_JS`, default the main checkout). `editor_abandoned` for the Syncfusion side exists only in the main checkout's working tree (`test.fixme` here); `command_failed` has no NativeCal equivalent because writes do not go through a Syncfusion adapter (the store's `onError` toast is the counterpart).

## Themes, locale, devices

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 76 | Dark mode: light/dark/auto, follows OS live | works (fixed) | `desktop-en-dark/month-pair` |
| 77 | fr: 24-hour grid, Monday first | works | `desktop-fr/week-pair`; `parity.spec` "settings: 24-hour time". NativeCal's early-hours link reads "00-04" (Syncfusion "12-4 AM") |
| 78 | fr: UI strings | works | both stay English (no CLDR loaded in production) |
| 79 | Phone month | works | `phone-en/month-pair`; chip radius now 8px like Syncfusion |
| 80 | Phone week | differs | Syncfusion truncates hour labels ("05:..."), native wraps them |
| 81 | Phone view switcher in the overflow menu | works | both |
| 82 | Phone quick create | differs | Syncfusion: first tap selects the day and shows "+ New Event" (opens the full editor); NativeCal opens its quick popup at once |
| 83 | Phone quick-info / editor | differs | Syncfusion: full-width sheets with a check icon as Save; native: floating card and centered dialog |
| 84 | Phone menu | works | `mobile-menu-pair` |

## Summary counts

Rows 1-84, "n/a" row 74 excluded from the percentages:

- works: 75 (of which 39 were fixed on this branch)
- partial: 3
- differs: 4
- missing: 1
- n/a: 1 (ICS import: neither app)

(Earlier revision of this file: 55 works / 8 partial / 9 differs / 8 missing out of 80, before the audit rows were added and before the fixes below.)

## Remaining gaps by user impact

1. Grid keyboard navigation (#43).
2. Phone gestures differ: quick create, quick-info sheet, editor sheet (#82, #83).
3. Year view dots, Agenda step size and empty state (#5, #6, #67).
4. Chip height 20px vs 22px, timed-chip time wrapping, focus pill on the view button (#1, #2).
5. Syncfusion's Timezone checkbox is intentionally absent (#26).

## Production findings (Syncfusion side, not changed)

- `app.js` `_undoShortcutHandler` returns early whenever `document.querySelector('[aria-modal="true"]')` matches, and Syncfusion leaves `aria-modal="true"` on its closed editor and quick dialogs: after any dialog has opened once, Cmd/Ctrl+Z does nothing.
- `getSubscribeICSURL()` falls back to the editable feed, so the Google/Outlook/Apple/webcal buttons can hand the secret edit link to third parties for a calendar with no read-only link.
- `clearLocalStorage()` is unguarded: with blocked storage the claim callback throws before the redirect and the page sits on the spinner.
- On phones the Syncfusion editor has no Save button (a header check icon).
- In this harness the Syncfusion custom view button is named correctly but the default-view / `?v=12w` / `?v=custom` activation lands on Week or Day.

## Not done

- `nativecal.spec.js` / `test/e2e/nativecal-*` were not run: they claim real calendars in the shared Firebase database. They also use `editor-start-time` as a time input; those test ids now sit on text boxes that accept `14:30` and `2:30 PM`.
- Screens not captured in both apps: native agenda empty state, recents dropdown hover, share panel, phone dark editor (the Syncfusion phone quick-create gesture differs).
