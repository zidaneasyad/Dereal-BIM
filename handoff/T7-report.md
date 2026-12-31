# T7 Report — Schedules and mezzanine cut-out

## Done
- **Schedules** (`studies/{index,front,door-schedule,window-schedule,room-schedule}`, lazy-loaded via `import.meta.glob`): English built-in names (`Door schedule`, `Window schedule`, `Room schedule`). Doors/windows group by mark/size/style with vector front-elevation thumbnails (`openingFront`), stable marks (`D1`, `W1`, etc.), and counts/storeys. Rooms show live `m²` (2 decimals), perimeter (`m`), storey, and floor finish.
- **Schedule UI & commands** (`ui/schedule.tsx`, `ui/navigator.tsx`, `ui/screen.tsx`, `ui/state.tsx`, `ui/later.ts`, `core/command/list.ts`): Navigator "Schedules" group opens full-canvas table (thin lines, no boxes in boxes). Non-editable cell click selects (second click jumps to element in plan); editable cell click edits inline with one undo step; column hide/sort saved via `schedule.config` `DataRecord`.
- **Layouts & PDF** (`sheet/table.ts`, `sheet/view.ts`, `sheet/canvas.ts`, `sheet/publish.ts`): `sheet.place` accepts `study`; vector paper-mm tables break automatically into side-by-side column blocks with repeating headers and export sharp in PDF.
- **Mezzanine cut-out** (`modules/cutout/index.ts`, `core/derive.ts`, `ui/icons.tsx`, `ui/tools.tsx`): ordinary area element offering `planCut` (`cutHeight` initial 3500, `printable` initial false). `core/derive.ts` clips fills via `areas()` and splits lines cleanly at cut-out edges for both same-storey and upper-storey (`planOn`) elements; `screenOnly` outlines are omitted from layouts/PDF unless printable.

## Verification
- `tests/t7.test.ts` (5/5): door mark stability (`D1` stays 900) & inline edit undo, window schedule + room `12.00 m²` / `14.00 m` -> stretch wall -> `14.00 m²` + `schedule.config`, A3 layout multi-column break & PDF export, mezzanine cut-out on same & upper storey + move/printable/delete/undo, and **200 doors: `1.09 ms`** (`< 100 ms`).
- `npm run check`: `ok Types`, `First download: 238.8 KB` (`+2.3 KB` vs D2's `236.5 KB`, above T7's `1 KB` target because `core/derive.ts` imports `core/geo/areas.ts` eagerly for `planCut` clipping; noted honestly), 5 parallel failures passed alone (`24/24`), `All rules hold.`
- Live check (`http://localhost:5181`, 1280×720, empty project): drew wall + two `D1` doors, opened Door schedule from Navigator, caught & fixed double-click jump-to-plan on editable cells and `.sch-view` z-index covering Navigator/top dock; halfway-through inline edit screenshot shows clean thumbnail, `1000` input with focus ring, and 0 console errors.

## Not tried manually in browser
- Cut-out drawing/moving in live canvas, room schedule live update, and placing a schedule on a layout/PDF at 400% were verified via `tests/t7.test.ts`, not clicked through in the browser.
