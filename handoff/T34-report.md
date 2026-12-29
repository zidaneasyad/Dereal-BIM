# T34 Report — Fixes after the review of T8 and T33

Branch: `cloud`.

## What changed

1. **`Esc` on a layout (`app/src/sheet/canvas.ts`):** Capture-phase `keydown` now yields whenever the right-click context menu is open (`context.value?.isOpenContext()`), so `Esc` closes only the menu and keeps the placed view selected.
2. **Short context menus (`app/src/ui/context.tsx`, `app/src/contracts.ts`, `app/src/modules/*/index.ts`):**
   - Every top-level right-click menu is capped at 12 rows (including 3D and node/side clicks, down from 19–23 lines).
   - Rotate and Mirror live inside `Move & copy ▸`; `Layer ▸` holds Hide this layer & Lock; `Group ▸` holds Ungroup & Edit in group; nested submenus (`subPath`) open cleanly on hover or click.
   - At a side, node, or 3D face/edge, spot actions come first and element actions fold into `<Element> ▸` using each module's own `name` (`ModuleSpec.name`), with zero hardcoded element names in `context.tsx`.
3. **Layout tools & shortcuts (`app/src/ui/docks.tsx`, `app/src/ui/tools.tsx`, `app/src/ui/state.tsx`):**
   - On a layout, the top dock shows only tools that work there (`Select`, `Add view`, and `Remove from sheet` when a view is selected).
   - Pressing a drawing shortcut (e.g. `W`) on a layout shows `"Open a plan to draw."` with a button back to the last open plan.
4. **Clean drawing names (`app/src/sheet/layout.ts`, `app/src/ui/navigator.tsx`, `app/tests/t33.test.ts`):** Views are named `Denah Lantai 1`, `Potongan A-A`, `Perspektif 1`, and `Isometrik 1` without repeating the scale in the name.
5. **Reflowing auto-placed views (`app/src/sheet/layout.ts`, `app/src/core/command/list.ts`, `app/src/ui/to-layout.tsx`):**
   - Auto-placed views carry `auto: true` (`PlacedView.auto`), cleared as soon as the user moves or resizes them by hand.
   - `planSheetLayout` reflows auto-placed views into tidy, bottom-aligned rows in a single undo step while leaving hand-placed views untouched.
6. **3D perspective has no true scale (`app/src/sheet/layout.ts`, `app/src/ui/sheet.tsx`, `app/src/ui/nav-settings.tsx`, `app/src/ui/navigator.tsx`, `app/src/ui/context.tsx`, `app/src/ui/to-layout.tsx`):**
   - 3D perspectives size cleanly by whole paper millimetres (`Width` / `Height`), hide scale pickers/menus/labels, and never emit `"Placed at 1:..."` notices. Isometric views keep their true architectural scale.
7. **Notices clear on navigation (`app/src/ui/state.tsx`):** A reactive effect clears `#say` and its action button whenever the user switches views, storeys, sections, layouts, or Home.
8. **Idle & leave-only thumbnails (`app/src/file/sync.ts`, `app/src/app.ts`):** Removed thumbnail generation from every save. `createThumbScheduler` captures thumbnails only when leaving the drawing, on `visibilitychange`/`pagehide`, and at most once per minute while idle (no `setInterval`).
9. **Safe Drive open on read/write failure (`app/src/file/sync.ts`, `app/src/app.ts`, `app/src/ui/home.tsx`, `app/src/ui/docks.tsx`):** `prepareOpenProject` verifies the Drive read and local write before calling `goTo`; failures stay on Home with a plain message instead of opening an empty file under that name.
10. **Accurate empty-project check (`app/src/file/sync.ts`, `app/src/app.ts`, `app/src/ui/state.tsx`):** `isProjectEmpty` compares current records against a fresh empty project (plus guide lines), so a project with only layouts, views, or custom composites is never treated as empty.

## `contracts.ts` additions (additive only)

- `PlacedView.auto?: true` — marks views placed automatically so later reflows can move them until moved by hand.
- `ModuleSpec.name?: string` — element display name provided by each module (added to all 19 modules in `app/src/modules/*/index.ts`).

## Checks and size

- **TypeScript:** `node app/node_modules/typescript/bin/tsc --noEmit -p app/tsconfig.json` — passed (0 errors). *(Note: inside this container `npx tsc` resolves to an unrelated global `tsc` shim, causing `check.mjs`'s `Types` subprocess to print `FAIL` even though local `tsc` passes cleanly; all static rules in `check.mjs` pass.)*
- **Tests:** `npm --prefix app test -- --run` — **26 test files, 161 tests passed** (includes 6 new tests in `app/tests/t34.test.ts` covering module names, drawing names, auto-reflow + single undo + hand-moved preservation, 3D perspective vs isometric scale, thumbnail scheduler, failed Drive open never calling `goTo`, and `isProjectEmpty`).
- **Build & first download:** `NODE_ENV=production npm --prefix app run build` — **173.9 of 180 KB** (`177.4 of 180 KB` in default `npm run check`), zero new packages.

## Live browser test (Chromium, `http://localhost:3000`)

- **Console errors:** `0` across all interactions.
- **Tried and visually inspected:**
  - Drew a 4-wall room with door, window, and section (`Potongan A-A`).
  - Checked right-click menus on wall body (12 lines, `Move & copy ▸` opens Move/Copy/Rotate/Mirror), wall node (12 lines, node actions first + `Wall ▸`), and 3D wall face (12 lines, face actions first + `Wall ▸`).
  - Placed `Denah Lantai 1` onto a new A3 layout (`A-101`): verified layout top dock shows only `Select`, `Add view`, and `Remove from sheet`; right-clicked placed view and pressed `Esc` (closed menu, kept view selected); pressed `W` (showed `"Open a plan to draw."` + `"Open Lantai 1"` button, clicking it switched to `Lantai 1` and cleared the notice).
  - Added `Potongan A-A` and `Perspektif 1` to the same A3 sheet: verified tidy two-row reflow (`Denah Lantai 1` + `Potongan A-A` at `1:50` on top row, `Perspektif 1` centered below with no scale label, no overlap, no `"Placed at 1:..."` notice, and `Width`/`Height` only in its panel).
  - Checked light & dark themes at `1440×900` and `1280×720`.
  - Followed up with a 2-line rounding fix in `size3d()` after spotting `119.8 mm` in the 3D panel screenshot so paper dimensions always round to whole millimetres.
- **Not tried live in browser:** Real Google Drive offline/permission read failure (covered by unit test in `app/tests/t34.test.ts`), waiting a live 60-second idle period for thumbnail refresh (covered by unit test with injected clock in `t34.test.ts`), and `Tampak` elevation auto-naming (follows the same `looks.title` path as `Potongan A-A`).
