# NativeCal vs Syncfusion: parity checklist

Goal: leave Syncfusion without losing a feature, and keep NativeCal looking like the Syncfusion app.
Production app: `public/index.html` + `public/app.js` (Syncfusion ej2 23.2.6). Replacement: `public/nativecal/`.

How this was produced (Oct 16 2026, fixed clock Wed Oct 14 2026 10:30):

- Inventory from `app.js`, `index.html`, `style.css`, `ScheduleAdapter.js`, and a method-by-method and template diff of `index.html` vs `nativecal/index.html`.
- Screenshots: `node scripts/nativecal-parity-shots.js <profile> [screen...]` writes `snapshots/nativecal-parity/<profile>/<screen>-{syncfusion,native}.png`;
  `scripts/nativecal-parity-pair.sh <profile>` joins each pair into `<screen>-pair.png` (Syncfusion left, NativeCal right).
  Profiles: `desktop-en` (1280x800), `desktop-en-dark`, `desktop-fr` (fr-FR, Europe/Paris), `phone-en` (390x844, touch), `phone-en-dark` (script only; see gaps).
  `snapshots/` is git-ignored, so regenerate with the commands above.
- Same seeded data in both apps (homepage draft in localStorage, `test/journeys/parity-helpers.js`).
- Tests: `test/journeys/nativecal-parity.spec.js` drives the same flows against both apps and asserts on the saved events.

Status legend: **works** = same behavior, **partial** = present but incomplete, **missing** = absent, **differs** = both exist but not alike (look or behavior).
"Fixed" marks gaps closed in this pass (commits on this branch).

## Views and navigation

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 1 | Month grid: full weekday names, date top-left, "Oct 1" on the 1st, spanning bars, today as a pink dot, weekend shading | works | `desktop-en/month-pair`. Region by region: weekday row and date numbers line up; chip colors, times ("09:00 AM"), "+2 more" match. Differences: toolbar title is 12px vs 14px, toolbar 2px shorter, native bars 3px wider, Syncfusion's outer frame extends 50px below the grid, recurring icon is a different glyph (see #12) |
| 2 | Week view: all-day row, 30-minute slots, now line, hours before Start hour behind a "12-4 AM" link | works | `week-pair`. Gutter, all-day chip, slots, "12-4 AM" link identical. Differs: timed chips wrap their time text (Syncfusion ellipsizes), the now line is dark grey across all days (Syncfusion: pink on today only), active view button is pink text (Syncfusion: grey pill) |
| 3 | Day view | works | `day-pair`. Same layout; overlap columns match |
| 4 | 3 Months view | works | `3months-pair`; "Nov 1" month-start labels match |
| 5 | Year view | partial | `year-pair`. Layout matches; NativeCal draws event dots for every event, Syncfusion draws them only through its custom dot pass. Year toolbar title is larger in Syncfusion |
| 6 | Agenda view (7 days, "All day (Day 1/3)", multi-day split) | partial | `agenda-pair`: rows, times and "(Day 1/2)" match. Differs: next/prev moves 1 day in Syncfusion, 7 days in NativeCal (`agenda-empty-pair`); native empty state "No events" was not captured |
| 7 | Custom view (Settings: N days/weeks/months) | missing | Native only has the fixed "3 Months" button; `updateCustomViewInSchedule` is a stub, so the Custom view settings do nothing. Any custom default opens as 3 Months |
| 8 | Toolbar: prev/next, title with month/year picker, view buttons | works | `date-picker-pair`: picker size, pink "Oct", TODAY link match (picker is 6px higher in native) |
| 9 | Syncfusion's hidden "Today" toolbar button | works | Hidden in production CSS (`style.css:297`); native `v2` shows Today, default look does not |
| 10 | Deep links `?v=week&d=2026-11-03` (and `view=`, `date=`, `custom&dur=`) | works (fixed) | Test "opening the page with ?view=week...". Was missing: native ignored them. `applyUrlView()` in `nativecal/app.js` |
| 11 | Opening view from the calendar default / personal default view setting | works (fixed) | Test "personal default view setting". Was a stub. `applyDefaultView()` |
| 12 | Recurring-event icon on chips | differs | Syncfusion circular arrows, native "repeat" glyph (`month-pair`, `agenda-pair`). Cosmetic |
| 13 | Extended hours toggle (12-4 AM) | works | Link in week/day gutter (`week-pair`) |
| 14 | "+N more" opens a popup listing the day's events | works (fixed) | `more-popup-pair`; test "+N more lists...". Was: native jumped to Day view |
| 15 | Click a date number opens Day view | works | native `openDay` |
| 16 | Multi-day timed event (10 PM - 2 AM) with « » continuation arrows | partial | `month-pair`: Syncfusion shows `»` / `«` arrows; native shows start/end times only |

## Creating, viewing, editing

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 17 | Quick-add popup on cell click: "Add title", date line, MORE DETAILS / SAVE | works | `quick-create-pair`; test "quick-add on a month day". Native title font is 4px smaller; popup anchored a few px higher. Saved all-day end differs in form only (#19) |
| 18 | Quick-add on a time slot (30-minute event) | works | Test "quick-add on a week slot": start equals the slot in both |
| 19 | All-day storage: local-midnight start, exclusive end | differs | Syncfusion stores next-midnight; NativeCal stores next-midnight minus 1 ms (`Event.allDayStoredRange`, legacy form). Every reader rounds to the nearest midnight so both mean the same day, but they are not byte-identical (test comment) |
| 20 | Quick-info popup: colored header, edit/delete/close, date line, linkified description | works | `quick-info-pair`. Header 66px vs 64px; clipboard glyph vs lines glyph; native adds "Repeats every..." line (Syncfusion: "Every week(s) on Mon, Wed, Fri") |
| 21 | Event editor fields: Title, color dropdown, Start/End, All day, Repeat, Description, DELETE/SAVE/CANCEL | works | `editor-edit-pair`; tests "edit: renaming..." and "edit: an all-day event stays all-day" |
| 22 | Editor date/time inputs honor Settings date format and 12/24h | differs | Syncfusion types into one picker (`10/14/26 02:00 PM`, `14/10/2026 14:00` in fr; `desktop-fr/editor-edit-pair`). NativeCal uses browser `<input type=date/time>`, which follows the browser locale, not the Settings choice |
| 23 | Timezone checkbox in editor | differs | Syncfusion shows it; nothing is stored. NativeCal leaves it out on purpose (no data loss) |
| 24 | Location field | works | Hidden in production (`style.css:399`); not offered in native either |
| 25 | Repeat: Daily / Weekly (day toggles) / Monthly / Yearly with interval and Never / Until / Count | partial | `editor-recurring-series-pair`: Weekly matches. Syncfusion also offers Monthly "day N" vs "first Monday" and the Yearly month picker; native only has the interval. A stored rule with those parts is kept verbatim when untouched |
| 26 | Edit a recurring event: "Edit Event" / "Entire series" prompt | works | `edit-recurring-prompt-pair` identical; tests "recurring: Edit Event on one occurrence...", "Entire series edit" |
| 27 | Edit "this and following" | works | Native (v2 only; default look matches Syncfusion's two-button prompt) |
| 28 | Delete: confirm dialog | works | `delete-confirm-pair` identical (title, text, buttons); tests "delete: asks first", "Cancel keeps" |
| 29 | Delete recurring: this occurrence / entire series | works | `delete-recurring-prompt`; tests "deleting one occurrence", "deleting the entire series" |
| 30 | Undo toast after a delete ("Deleted "X" Undo") | works (fixed) | `delete-undo-toast-pair`; test "press Undo in the toast". Default look had none. Style differs: Syncfusion light toast with info icon, native dark pill |
| 31 | Cmd/Ctrl+Z undo and server-history undo | missing | Test fixme. NativeCal does not use EventStore. Note: the production shortcut is itself broken once any Syncfusion dialog has opened (see "Production findings") |
| 32 | Recent changes dialog and Settings link, restore deleted/edited events | missing | `index.html:1341-1472` has no native counterpart; needs the /history reader (`loadUndoEntries`, `undoChange`) |
| 33 | "Edited N ago" header link | partial | Native shows the label (`loadLastEdit`) but it does not open Recent changes |
| 34 | Drag to move (month, week, day) | works | Tests "drag in month view", "drag in week view" |
| 35 | Resize in week/day | works | Test "resize in week view" |
| 36 | Drag/resize one occurrence of a repeating event | missing | Test fixme: `startDrag` returns for recurring events; Syncfusion moves just that occurrence (exception row, broken-repeat icon) |
| 37 | Drag/resize disabled on touch | works | Both off on touch devices (tests skip phones) |
| 38 | Drag-to-create | works | Native v2 only; Syncfusion has none |
| 39 | Keyboard: Escape closes panels | works (fixed) | Added in `mounted()`; Escape on editor/popover already existed |
| 40 | Keyboard: Cmd/Ctrl+E opens quick add | works | Both |
| 41 | Syncfusion built-in keyboard navigation (arrows, Enter, Delete on a selected event) | missing | Not verified key by key; native has no key handling on the grid |

## Header, panels, dialogs

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 42 | Header: logo + recents dropdown, help, search, settings, +Event, title, Notes | works | `month-pair` header identical |
| 43 | Help panel | works | `help-pair` identical, pixel for pixel |
| 44 | Notes panel | works | `notes-pair` |
| 45 | Search with text, results with dates, color filter dots | partial | `search-pair`: results match. Filter dots are plain spans in native (no `role=switch`, no aria-checked, no dashed "off" state) |
| 46 | +Event "Add Event by Typing" dialog (chrono parse, fields, examples) | works (fixed) | `quick-add-dialog-pair`. Fixed: color row was missing, picked color and a missing end were dropped (event could vanish). Test "+Event: typing a sentence..." |
| 47 | Settings: first day, time format, default view, start hour, theme | works | `settings-pair` |
| 48 | Settings: Date format (auto/US/ISO/EU) | missing | `settings-pair`: row absent; native has no `resolveDateFormat` |
| 49 | Settings: Event colors and labels, "+ Add category" up to 16 | partial | Colors/labels edit works; "+ Add category" missing |
| 50 | Settings: Recent changes row | missing | See #32 |
| 51 | Share panel: edit link, view-only link + short alias, current view link, ICS links | works | Same markup; "current view" link was a stub, now carries `?date=&view=` (fixed) |
| 52 | Share: Subscribe (webcal), Google, Outlook, Apple buttons | works (fixed) | Copied from production |
| 53 | Share pill copy-link + "Link copied" | works | `copyShareLink` |
| 54 | Claim URL: claims directly | works (fixed) | Native still showed the old "Name your calendar" interstitial (`claim-dialog-pair`) |
| 55 | Taken URL: inline "is taken, try: ..." with free alternatives | works (fixed) | Test "claiming a taken URL name..." (existence check stubbed; no database access). Was a blocking `alert` |
| 56 | Homepage draft: events kept, URL suggestion re-randomized | works (fixed) | Test "homepage draft keeps its events". Native reused the stored id (month-pair: `parity01`) |
| 57 | Corrupt/blocked storage still opens the calendar | works (fixed) | Test "corrupt saved draft...". Native `JSON.parse` threw |
| 58 | First-run welcome dock | missing | `month-pair` first screenshot of production showed it; native has none |
| 59 | Rename calendar (title click) | works | `renameCalendar` |
| 60 | Rename URL / randomize | works | `randomizeId`, `renameCalendar` |
| 61 | Recent calendars dropdown, pin, remove | works | Shared `NavigationDropdown`; the hover screenshot did not trigger in either app, so not visually compared |
| 62 | Read-only `/view/<slug>` | works | `readOnly` prop hides edit/delete/create |
| 63 | Existing-calendar sync, merge, write gate recovery | works | Same `CalendarDataService` hooks (`onSyncRefused`, `onSyncPaused`) |
| 64 | Flush pending write on pagehide/hidden | works (fixed) | Missing: a closing tab could lose the last edit |
| 65 | Toasts: could not save, event needs start/end | works (fixed) | `onSyncFailed`, `onIncompleteEvents` |
| 66 | Toast: calendar created, copied | works | `showToast` |
| 67 | ICS export (feed URLs) | works | Share panel links |
| 68 | ICS import | works | Neither app imports files (quick-add parses text only) |
| 69 | Analytics / author signal | partial | Native keeps `AuthorSignal.touch`; most `track(...)` calls (event added, claim funnel, subscribe) are absent |

## Themes, locale, devices

| # | Syncfusion behavior | NativeCal | Evidence |
|---|---|---|---|
| 70 | Dark mode: light/dark/auto, follows OS live | works (fixed live follow) | `desktop-en-dark/week-pair`: native grid is #1e1e1e, Syncfusion's slots are lighter (#2d2d2d) with striped rows; text and chip colors match |
| 71 | fr: 24-hour grid, Monday first | works | `desktop-fr/week-pair`; test "settings: 24-hour time". Native early-hours link reads "00-04" (Syncfusion "12-4 AM", wrong for 24h), native is better |
| 72 | fr: UI strings | works | Both stay English (no CLDR loaded in production) |
| 73 | fr: date typed in the editor as 14/10/2026 | differs | See #22 |
| 74 | Phone month | works | `phone-en/month-pair`: toolbar, claim row, chips match. Syncfusion rounds chips to 8px (native 4px); weekday names truncate in Syncfusion |
| 75 | Phone week | differs | `phone-en/week-pair`: Syncfusion truncates hour labels ("05:..."), native wraps them in two lines with a wider gutter |
| 76 | Phone view switcher in the overflow menu | works | Both |
| 77 | Phone quick create | differs | Syncfusion: first tap selects the day and shows "+ New Event", which opens the full editor. NativeCal opens its quick popup on the first tap (`phone-en/quick-create-pair`) |
| 78 | Phone quick-info | differs | Syncfusion: full-width sheet; native: floating card |
| 79 | Phone editor | differs | Syncfusion: full-width sheet with a check icon as Save; native: centered dialog with SAVE button |
| 80 | Phone menu (search, settings, +Event, help) | works | `mobile-menu-pair` |

## Summary counts

Rows 1-80, counted by status:

- works: 55 (14 of them fixed in this pass)
- partial: 8
- differs: 9
- missing: 8

## Top gaps by user impact (remaining)

1. No Cmd/Ctrl+Z, server-history undo or Recent changes dialog (#31, #32, #50).
2. Repeating events cannot be dragged or resized (#36).
3. No Date format setting; editor date/time follow the browser, not Settings (#22, #48).
4. Custom view (N weeks/months) settings do nothing (#7).
5. Monthly/Yearly repeat patterns cannot be authored (#25).
6. No "+ Add category" (#49).
7. Welcome dock missing (#58).
8. Phone create/quick-info/editor gestures differ (#77-79).
9. Analytics events are mostly absent (#69).
10. Visual polish: toolbar font and height, recurring glyph, now-line color, dark slot shade, continuation arrows (#1, #2, #12, #16, #70).

## Production findings (Syncfusion side, not changed)

- `app.js` `_undoShortcutHandler` returns early whenever `document.querySelector('[aria-modal="true"]')` matches, and Syncfusion leaves `aria-modal="true"` on its closed editor and quick dialogs. After any dialog has opened once, Cmd/Ctrl+Z does nothing. Test: "delete then undo with Cmd/Ctrl+Z" (fixme, reason inline).
- On phones the Syncfusion editor has no Save button (a header check icon), which matters for any test or support script that looks for `.e-event-save`.

## Not done

- Did not run `nativecal.spec.js` / `test/e2e/nativecal-*`: they claim real calendars in the shared Firebase database.
- Screens not captured in both apps: native agenda empty state, recents dropdown hover, share panel (needs an existing calendar), recent changes dialog (native lacks it), phone dark editor (script fails on the Syncfusion phone quick-create gesture).
