# NativeCal Full-Parity Verification — 2026-07-16

Follow-up to `nativecal-gap-analysis.md`: every actionable gap (G1–G16) was
implemented (3 parallel subagents + integration pass) and then **live-verified
in the browser** against a deterministic fixture (recurring daily event,
all-day event, 3-day multi-day event, 5-event overflow day, linkified
description). Default renderer unchanged — nativecal remains opt-in via
`?native=1` / `/nativecal/…`.

## How to verify yourself

Open **`/nativecal/test.html`** (with `firebase serve --only hosting -p 8200`):
a 59-item side-by-side harness — Syncfusion left, native right, same data.
Click a row to load its setup state into both frames, mark ✓/✗, export results
as markdown.

## Live verification results (all interactive, real DOM)

| Gap | What was verified | Result |
|-----|-------------------|--------|
| G1 exceptions | Deleted Jul 15 occurrence via scope modal → master got `recurrenceException: 20260715T160000Z`; only Jul 15 vanished | ✅ |
| G1 edit scope | "This event" edit on Jul 17 → exception appended + standalone child (`recurrenceID` set, no rule); grid shows edited title only on Jul 17 | ✅ |
| G1 round-trip | **Syncfusion renderer loaded the same data: hides Jul 15, shows the edited child on Jul 17** — scoped edits interop across engines | ✅ |
| G2 all-day row | "Conference day" renders in a dedicated strip above the Week hour grid, not inside it | ✅ |
| G3 multi-day span | "Beach trip" (Jul 20–22) chips on all 3 days, `◂` continuation styling, time prefix on first day only | ✅ |
| G4 +N more | Jul 24 (6 events) caps at 3 chips + "+3 more"; popover lists all; Escape closes | ✅ |
| G5 recurrence editor | Weekly → BYDAY pills row; end condition Never / On date / After N times | ✅ |
| G6 color filter | Toggling a color circle hides that type from the whole calendar grid, restores on re-toggle | ✅ |
| G7 agenda click | Agenda rows clickable → event popover opens | ✅ |
| G8 top resize | Dragged top handle of 10–11 AM event up 1 h → start 9 AM, end unchanged, 30-min snap | ✅ |
| G9 drag-select | Time grid: 2 PM→4 PM drag → quick-create with that exact range. Month: Jul 6→8 drag → all-day event spanning 3 days | ✅ |
| G10 occurrence drag | Dragged a recurring instance +2 h → exception stamp + child at 11:00, master untouched | ✅ |
| G12 keyboard | ArrowRight → next month, `t` → today; Delete/Enter wired through popover handlers | ✅ |
| G13 custom chips | 3-Months view chips show `↻ 9:00 AM …` time prefix | ✅ |
| G14 linkify | Popover description renders `https://example.com` + `mailto:` as links (HTML-escaped first) | ✅ |
| G15 URL aliases | `?view=q` → active "3 Months" custom view (Jul/Aug/Sep stacked) | ✅ |
| G16 month-start | "Jul 1" / "Aug 1" labels on first-of-month cells | ✅ |

Zero console errors across the entire interactive session.

## Bugs found & fixed during verification (commit `2d9cfd0` + `224c100`)

1. **Scope handlers used the instance's synthetic id** (`masterId_startMs`) as
   the master id → could never find the master. (Cross-agent contract seam.)
2. **rrule expansion dropped the first occurrence** and generated occurrences
   at parse-time-of-day: `rrulestr().options` bakes `byhour/byminute/bysecond`
   from a default "now" dtstart. Anchored to local day at 00:00 floating-UTC.
3. **Time-gutter labels drifted 10px per hour** (`-mt-2.5` on every row
   collapsed 50px rows to 40px against 50px/hr event math). Pre-existing;
   replaced with a transform.
4. **Numeric event times broke Syncfusion entirely** (`n.getTime is not a
   function` → zero events rendered): native editor paths emitted epoch ms.
   The shared `Event` model now normalizes number → ISO string at write time.

Bug #4 is the mirror image of the ISO-string-arithmetic class found in the
previous pass — reads needed `ms()` coercion, writes needed ISO normalization.
The data-layer contract is now enforced at the single shared model.

## Evidence

`snapshots/parity-audit/`:
- `test-harness.png` — dual-engine harness
- `01b-week-aligned.png` — all-day row + gutter alignment fixed
- `02-month-spans-overflow.png` — spans, +N more, Jul 1 marking
- `03-recurring-scope-modal.png` — This event / Entire series dialog
- `05-syncfusion-honors-nativecal-exceptions.png` — cross-renderer round-trip

## Remaining known divergences (intentional, documented in gap analysis)

Event hover tooltips / print (absent in reference too), rename-move (commented
out in both), extended-hours header-click toggle (settings checkbox covers it),
agenda nav step (14d vs 1mo), equal-width overlap packing. Quick-create popover
for a multi-day drag-selection shows the start date only (range is saved
correctly) — cosmetic.

## Bottom line

**Every UI-reachable Syncfusion feature is now implemented in nativecal and
verified working**, including the hardest one — recurring-event edit/delete
scoping with Syncfusion-compatible `recurrenceException`/`recurrenceID` data
that round-trips between engines. The native renderer remains opt-in; nothing
about the default experience changed.
