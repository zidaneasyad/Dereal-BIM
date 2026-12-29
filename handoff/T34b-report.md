# T34b Report

Five points from `handoff/T34-review.md`.

## What changed

1. **Perspective framing (`app/src/sheet/view.ts`, `app/src/sheet/canvas.ts`, `app/src/ui/sheet.tsx`)**
   - Added `perspectiveProject()`, `perspectiveFit()`, `fit3dFrame()`, and `fit3d()` using the same `FOV` and `EYE` from `view3d/orbit.ts` (no `three` import outside `view3d/`), solving the exact perspective distance and target centre so every 3D corner fits inside the frame with ~5 mm free all round (`PERSPECTIVE_MARGIN = 5`).
   - Wired `defaultFrame()`, `extent()`, `centreOf()`, manual sheet placement (`canvas.ts`), and `Centre again` (`ui/sheet.tsx`) to use it. Exported `perspectiveFit` and `fit3dFrame` so T38 can reuse the exact same numbers.
2. **Error message above home page (`app/src/ui/app.css`)**
   - Raised `#say` `z-index` from `8` to `25` so it always renders above `#home` (`z-index: 20`).
3. **Keep scaled views' scale when arranging (`app/src/sheet/layout.ts`, `app/src/ui/to-layout.tsx`)**
   - `budgetSlots()` gives scaled views (`plan`, `section`) their exact width/height first and lets unscaled 3D perspective frames take the remaining space; `packIntoRect()` also tries 2-column splits alongside row splits so e.g. Plan + Section stay `1:50` beside a smaller 3D perspective on A3.
   - Added `SheetPlan.note` + `scaleChangeNote()` so whenever a scale reduction is unavoidable, `#say` announces it plainly (e.g. `"Denah Lantai 1 and Potongan A-A are now 1:100, so all three fit on A3."`).
4. **Clear `"Open a plan to draw."` together with its button (`app/src/ui/screen.tsx`, `app/src/ui/state.tsx`)**
   - Added a `window` capture-phase `keydown` listener in `begin()` (ahead of `sheet/canvas.ts`'s `window` capture listener) that clears both `say` and `nextAct` on any non-modifier key (except Enter/Space while focused inside `#say`), and also cleared `say` inside `step()` on undo/redo.
5. **Wall menu: `Add door here` and `Add window here` straight in the menu (`app/src/ui/context.tsx`)**
   - Inlined hosted opening actions directly in the element menu when there are 2 or fewer (falling back to `Add here ▸` only when > 2 or if needed to stay within 12 rows). On a wall body (single or grouped), both appear directly in the 12-row menu.

## Contracts, packages & checks

- `contracts.ts`: no changes.
- New packages: none.
- `npm run check` in `app/`:
  - `ok   Types`
  - `ok   Build and size First download: 174.0 of 180 KB` (+0.1 KB over T34's 173.9 KB)
  - `ok   Tests` — 27 files / 164 tests (including `app/tests/t34b.test.ts` testing `8 × 6 × 3.5 m` at `238°/32°`, `30 × 6 × 3.5 m` at `238°/10°` and `215°/12°` through `view3d/cameras.ts`'s real `cameraFor()`, and A3 packing keeping `1:50` vs announcing `1:100` on `14 × 11 m`).
  - `All rules hold.`

## Tested in the real app (Chromium)

- **Tried and verified:**
  - `1440 × 900` (light & dark): drew a room, cut a section, sent Plan, Section, and Perspective to one A3 sheet — Plan and Section both stayed `1:50`, Perspective sat beside them completely inside its frame with ~5 mm white margin on all four sides and no clipped lower corner.
  - `1280 × 720` (light): right-clicked a grouped wall body — 12 rows total with `Add door here` and `Add window here` straight in the menu (no `Add here ▸`).
  - `1280 × 720`: on an open A3 sheet with a selected frame, pressed `W` (`"Open a plan to draw."` + `Open Lantai 1` button appeared), pressed `Esc` (both text and button disappeared — caught and fixed a `window` vs `document` capture ordering bug on `sheet/canvas.ts`), pressed `W` again without selection then `Esc` (both disappeared), pressed `W` then `Ctrl+Z` (both disappeared).
  - `1280 × 720`: created two projects, cleared browser storage while on `#home`, clicked the missing project card — error banner appeared cleanly above `#home` (`z-index: 25` over `20`, confirmed top-most hit element).
  - Zero console or page errors throughout.
- **Not tried by hand in the browser:**
  - The `30 × 6 m` low-angle perspective and the unavoidable `14 × 11 m` scale-drop message were verified via unit tests (`app/tests/t34b.test.ts`), not hand-drawn in Chromium.
  - A real Google Drive read failure (tested by clearing IndexedDB on `#home`).
