# NativeCal Gap Analysis — Syncfusion (150 features) vs NativeCal (142 implemented)

_Date: 2026-07-16. Derived from `syncfusion-feature-inventory.md` × `nativecal-implementation-inventory.md`,
plus direct code verification. Feature IDs reference those inventories._

> **STATUS UPDATE (same day): ALL GAPS G1–G16 IMPLEMENTED AND LIVE-VERIFIED.**
> G17 (agenda nav step) left as-is — nativecal steps its visible window (14 days),
> which matches its own agenda span; divergence documented. Implementation commits:
> `880fa57` (editor G5), `ec435a0` (app wiring G1/G6/G12/G14/G15),
> `5248f93` (renderer G1–G4/G6–G10/G13/G16), `224c100` + `2d9cfd0` (integration
> fixes found during live verification). Interactive verification evidence in
> `snapshots/parity-audit/`; verify manually anytime at `/nativecal/test.html`
> (59-item side-by-side harness). Four additional bugs found & fixed during
> verification: rrule first-occurrence drop, gutter label drift, instance-click
> master swap, numeric-time writes breaking Syncfusion.

## Summary

Of 150 reference features, **~135 are at parity**. The remaining gaps cluster into
**17 actionable items** (G1–G17) and **5 intentional skips**. One gap (G1) is a
cross-renderer **correctness bug**, not just a missing feature: nativecal ignores
`recurrenceException`, so occurrences deleted/edited in the Syncfusion app still
render in nativecal.

## Gaps to fix

### P0 — feature loss / correctness

| ID | Gap | Reference | Detail |
|----|-----|-----------|--------|
| G1 | Recurring edit/delete **scoping** + `recurrenceException` support | E17, E18 | No "This event / Entire series" dialog; expansion never skips exception dates (renders occurrences deleted in Syncfusion). Fix: scope dialog on edit/delete of an instance; "this event" = append occurrence UTC stamp (`yyyyMMddTHHmmssZ`) to master `recurrenceException` (+ standalone child event with `recurrenceID` for edits); expansion skips exception dates. |
| G2 | **All-day row** in Day/Week time grid | D9 | All-day events currently render at top:0 inside the hour grid. Add a dedicated all-day strip between header and grid. |
| G3 | **Multi-day events span** in Month/Custom | Syncfusion built-in | Multi-day events only render in their start-day cell. Render on every day spanned (continuation styling). |
| G4 | **"+N more" overflow** in month cells | D7 | Cells truncate. Cap visible chips (by cell height), show "+N more" link → popup listing that day's events (click-through to popover). |
| G5 | Recurrence editor **BYDAY + COUNT** | E11 | Editor exposes only FREQ/INTERVAL/UNTIL. Add weekday pills (weekly) + End condition: Never / On date / After N times. |
| G6 | **Color filter filters calendar view** | P6 | Syncfusion hides filtered types from the schedule itself; nativecal only filters search results. Pass `colorFilters` into renderer. |
| G7 | **Agenda rows clickable** | V6/E15 | Agenda rows have no click handler → can't open popover/edit from Agenda. |

### P1 — interaction parity

| ID | Gap | Reference | Detail |
|----|-----|-----------|--------|
| G8 | **Top-edge resize** | D2 | Only bottom handle exists. Add top handle (adjusts start, 30-min snap, min 30 min). |
| G9 | **Multi-cell drag-select to create** | D6 | Click-drag across cells (time grid: vertical range; month: day range) → quick-create spanning the selection. |
| G10 | **Drag recurring instances** | D1 + E17 | Currently hard-disabled. Enable; on drop apply as "this occurrence" edit (G1 machinery). |
| G12 | **Keyboard nav subset** | K6 | Left/Right = prev/next period; `t` = today; Delete = delete event while popover open; Enter = open editor from popover. (Skip full cell-focus model.) |
| G13 | **Time prefix on Custom-view chips** | parity w/ MonthView | Custom view chips are title-only; MonthView already shows `h:mm a` prefix. |
| G14 | **Linkified description in event popover** | M10/E12 | Syncfusion linkifies URLs/emails in the quick-info description; nativecal popover shows plain text. |
| G15 | **URL aliases `q`/`quarter`/`12w`/`12weeks` + `?dur=`/`?unit=`** | V4 aliases, U8 | nativecal's alias map only has d/w/m/y/a/c; `?dur`/`?unit` overrides not parsed. |
| G16 | **Month-start marking** ("Jul 1" on first-of-month cells) | M9 | Month/custom cells show bare day numbers; reference marks month boundaries. |
| G17 | **Agenda nav step** | V6 | nativecal steps 14 days. Verify Syncfusion's actual step in browser during screenshot pass; align. |

## Intentional skips (documented divergences)

| Item | Reason |
|------|--------|
| Event hover tooltips (X-10) | Not a feature of the reference app (only toolbar tooltips, M1 — already present). |
| Print (X-11) | Not present in reference. |
| Rename/move calendar (X-13) | Commented out in BOTH apps — parity by omission. |
| Extended-hours toggle by clicking disabled hour headers (D8) | nativecal clips hidden hours (no disabled cells to click); feature reachable via Settings checkbox (S16 parity held). |
| Stub functions X-14/15/16 | No-ops by design; behavior handled reactively. |
| Equal-width overlap packing (X-21) | Both engines approximate; visual-only. |

## Cross-renderer notes

- `recurrenceException` format follows Syncfusion (`yyyyMMddTHHmmssZ`, UTC of the
  occurrence start, comma-separated) so exceptions round-trip between engines.
  Edge: a DST-crossing occurrence could differ by an hour between engines'
  computed occurrence starts; nativecal therefore matches exceptions by local
  calendar day when *rendering* (tolerant) but *writes* exact UTC stamps.
- "This occurrence" edits create a standalone event carrying `recurrenceID` =
  master id — same shape Syncfusion produces, so edited occurrences round-trip.
