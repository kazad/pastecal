# Native Calendar — Full Parity Test Report (real data)

_Date: 2026-06-28. Tester: Claude. Method: `firebase serve` with production
Firebase, tested the real `/kalid` calendar (182 events, recurring + one-off,
2022–2025) in both renderers side by side, plus interactive CRUD on throwaway
calendars. Screenshots in `snapshots/rnd/`._

## Verdict

**The native renderer is at functional parity with Syncfusion and is now more
correct on real data than it was.** Five real bugs were found and fixed during
this pass — three of them (recurrence time, agenda sort, week stacking) would
have mis-rendered real calendars and were invisible in the earlier
synthetic-data testing. Every core UX surface was exercised end to end with no
console errors.

Branch `worktree-nativecal-parity`, test-pass commits:
```
5c1b78b feat: month-view start-time prefix (parity with Syncfusion chips)
3f1a17e fix: add missing Date format control to settings panel
b551d31 fix: agenda sort + week stacking broke on ISO-string event times
d2f40a3 fix: recurring event time + duration broken on real data
```
(on top of the P0/P1/P2/keyboard/`?native=1` work from the prior sessions.)

## Setup

- `firebase serve --only hosting -p 8200` applies the real hosting rewrites, so
  `/kalid` → Syncfusion app and `/nativecal/kalid` → native app, both hitting
  the same production Firebase DB. Confirmed identical data loads in both.
- Real data exercised: `Kalid's Log`, a daily recurring "Morning routine", and
  a dense month (Aug 2022, 53 events, 8 colors, 7–8 events/day).
- CRUD/persistence tested on throwaway homepage calendars to avoid polluting
  `/kalid`.

## Bugs found and fixed (real data)

| # | Bug | Impact | Fix | Commit |
|---|-----|--------|-----|--------|
| 1 | Recurring event **end time NaN** — `event.end - event.start` on ISO strings | every recurring instance lost its end time ("2:50 PM -") | normalize to ms before subtracting | d2f40a3 |
| 2 | Recurring event **time-of-day shifted** by TZ — rrule floating-UTC + `date.getTime()` | a 7 AM event showed at 2:50 PM | rebuild instance on occurrence's Y/M/D using original local wall-clock | d2f40a3 |
| 3 | **Agenda not chronological** — `a.start - b.start` on ISO strings = NaN → no-op sort | events listed in insertion order, not by time | `ms()` coercion helper applied to sort | b551d31 |
| 4 | **Week/day overlap packing** used raw ISO start/end | overlapping events could mis-stack | `ms()` coercion in layout + overlap math | b551d31 |
| 5 | **Date format setting unreachable** — renderer honored it, settings panel had no control | users couldn't change date format (Syncfusion has it) | added the `<select>` to settings | 3f1a17e |

Root cause for #1–#4 was one class: **event `start`/`end` arrive as ISO strings
from the data layer, and several spots did numeric arithmetic on them.** A
shared `ms()` helper now guards every start/end comparison. This class was
invisible with the synthetic Sample event (whose times happened to be numbers).

## Parity matrix (verified on real data)

Legend: ✅ pass · ⚠️ minor difference · 🔧 fixed this pass

### Views
| View | Result | Notes |
|---|---|---|
| Month | ✅ | Dense Aug 2022 (8 colors, 7–8/day) renders cleanly. Time prefix added 🔧 (was title-only). |
| Week / Day | ✅ 🔧 | Recurring "Morning routine" now 7–9 AM on every day (was broken). startHour offset correct. |
| Year | ✅ | Full 12 mini-months, per-day event dots. |
| Agenda | ✅ 🔧 | Now chronological within each day (was insertion order). |
| Custom ("5 Months" for /kalid) | ✅ | Honors the calendar's saved customViewDuration; stacked month grids. |

### Event CRUD (all verified interactively)
| Action | Result | Notes |
|---|---|---|
| Create — +Event natural language | ✅ | "lunch with Sarah tomorrow 12pm for 90 minutes" → correct subject/start/end via chrono. |
| Create — click empty cell | ✅ | QuickCreate popover → "Dentist appointment" placed on clicked day. |
| Edit — title/color/description | ✅ | Editor loads event; color change (→ pink #e3165b) + description saved and reflected. |
| Delete | ✅ | Event removed from grid. |
| Drag-move (month) | ✅ | "lunch with Sarah" dragged Jun 29 → Jun 17. |
| Resize (week) | ✅ | Sample event resized 12–1 PM → 12–5 PM (handle drag, 30-min snap). |
| Recurrence editing | ✅ | Editor Repeat=Weekly → event expands across weeks with ↻ icon and correct time. |

### Other UX surfaces
| Feature | Result | Notes |
|---|---|---|
| Notes panel | ✅ | Editable; "Notes…" textarea, accepts input. |
| Search | ✅ | Title search returns results with date/time + color filter row. |
| Search → jump-to-event | ✅ | Clicking a result navigates to the event's date, switches to Day view (timed), opens popover, closes search. |
| Settings — personal | ✅ 🔧 | First day, time format, **date format (added)**, default view (incl. Custom), start hour, theme. |
| Settings — calendar | ✅ | 8 color wells + editable labels, forced default view, extended-hours toggle. |
| Theme (dark/light/auto) | ✅ | Switching sets `data-theme` and recolors instantly. |
| Dark mode (system) | ✅ | Auto-detects; all views render correctly in dark. |
| Claim URL / slug | ✅ | Present and wired (unclaimed calendars correctly don't persist — same as Syncfusion). |
| `?native=1` opt-in + back-link badge | ✅ | Round-trips between engines on the same calendar. |
| Keyboard (Esc closes overlays, Cmd+E) | ✅ | (verified prior session) |

## Remaining differences (minor, non-blocking)

1. **"+N more" overflow** — Syncfusion caps events per month cell and shows a
   "+5 more" link; native shows **all** events in a taller/scrolling cell. This
   is a deliberate design difference, not a functional loss (no events hidden).
   Decide later whether to add a cap+overflow affordance for very dense days.
2. **`&amp;` in one title** — `/kalid` has an event literally stored as
   "Go to jon &amp; bharti" (old import escaped the `&`). Native renders the
   stored string verbatim. This is a **data-quality** artifact, not a renderer
   bug; both engines show what's stored. Could add entity-decoding on display if
   desired, but that risks diverging from what's saved.

## Write persistence — VERIFIED (cross-renderer)

Claimed a throwaway calendar (`nativetest628x`) from the native app and:
- The **claim itself persisted** to Firebase (calendar created with its events).
- Created "PERSISTENCE_TEST_marker" (Jul 2, 3 PM, 1h) in the **native** app →
  confirmed written to Firebase with correct ISO times
  (`2026-07-02T22:00:00Z`–`23:00Z` = 3–4 PM PDT).
- The earlier weekly-recurring, resized Sample event (rule + 5 PM end) also
  round-tripped: saved, reloaded from Firebase, re-rendered correctly.
- Loaded the same slug in the **Syncfusion** app → `scheduleObj.eventsData`
  contained the native-created marker. **Write in native, read in Syncfusion —
  confirmed.** (Test calendar deleted from Firebase afterward.)

The two renderers share the data layer cleanly; events written by either are
valid, correctly-typed, and visible to the other.

## What was NOT tested

- **ICS export** content correctness (URLs present; output not byte-compared).
- **Mobile / responsive** layout.

## Bottom line

The native calendar loads real production data correctly, renders every view,
supports the full CRUD + settings + search + recurrence feature set, and
**writes valid data to real Firebase that the Syncfusion app reads back** — all
with no console errors. The real-data pass paid for itself: it surfaced a
systemic ISO-string-arithmetic bug class that broke recurrence times and agenda
sorting — now fixed and verified. **No blocking parity gaps remain.** The native
renderer is ready to ship behind `?native=1` for wider testing; the only
follow-ups are cosmetic ("+N more" overflow) and untested edges (ICS byte
output, mobile layout).
