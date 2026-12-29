# T33 Report — Send to layout, and right click

## What Claude will do — verified in real Chromium (`http://localhost:3000`)

| Step | What was tested | Result | Screenshot |
|---|---|---|---|
| 1. Room → "To layout" → A3 → 1 undo | New project, drew 4-wall room, clicked `To layout` beside drawing style in bottom dock → popover showed `New layout` (`A4`–`A0`) and later existing layouts with live SVG paper thumbnails. Clicked `A3` → auto-saved `Lantai 1, 1:50`, created `A-101`, placed plan centered clear of title block and selected with resize handles, `"Add view"` button visible. `Ctrl+Z` undid the entire layout + saved view in 1 step. | Pass | `handoff/shots/T33/1-to-layout-popover.png`, `2-sheet-placed.png` |
| 2. Section + 3D to same layout + 3 views from Navigator | Drew section `Potongan A-A` → 1-click `Open Potongan A-A` button appeared in `#say`; clicked it (cleanly exited section tool), sent section and 3D view to `A-101` → all 3 views placed with zero overlap (`Placed at 1:100 so it fits on A3.`). Multi-picked 3 rows in Navigator (`Ctrl+click`), right-clicked → `Place 3 views on layout` → `New layout · A3` → placed in a tidy non-overlapping row on `A-102`. | Pass | `handoff/shots/T33/3-sheet-multi.png` |
| 3. Wall right-click (middle, corner) & "Add door here" | Right-clicked wall middle (`Swap outside and inside`, `Split here`, `Add door here`, `Add window here`, `Composite ▸`, transforms, `Select the same ▸`, `Copy settings`, `Layer ▸`, `Ungroup`, `Edit in group`, `Show in 3D`, `Settings`, `Delete`) and wall corner node (`Move this node`, `Round`, `Chamfer`, `Remove this node`, `Leave apart` at top). Clicked `Add door here` → door placed right at the pointer and selected. | Pass | `handoff/shots/T33/4-rmb-wall.png` |
| 4. "Select the same", Copy/Paste settings (1 undo), `Ctrl+C`/`Ctrl+V` | Right-clicked wall → `Select the same ▸ Same type` selected all 4 walls. Changed 1 wall's composite via right-click `Composite ▸`, `Copy settings`, selected all walls via `Same kind`, `Paste settings` applied to all walls, and 1 `Ctrl+Z` reverted all of them. `Ctrl+C` on `Lantai 1`, switched to `Lantai 2`, `Ctrl+V` pasted at pointer. | Pass | Covered in Chromium run |
| 5. Overlapping Door, Wall & Slab → "Below this" | Drew a slab over the room + door + wall, right-clicked where all 3 overlapped → hovered `Below this ▸` (`P1 · Door`, `W-001 · Wall`, `SL-001 · Slab`), hovering `SL-001 · Slab` highlighted the slab in the drawing, clicking it selected `SL-001`. | Pass | `handoff/shots/T33/5-rmb-below-this.png` |
| 6. Every menu type & edge cases | Tested Door menu (`Flip side`, `Swap hinge`, `Centre`, `Type ▸`), Slab menu (`Add an area`, `Take away an area`, `Add a hole`, `Follow the walls`, `Composite ▸`), While-drawing menu (`Finish`, `Back one point`, ways, `Cancel`), Empty drawing menu, Section line menu (`Open`, `Flip`, `Send to layout ▸`), Layout view menu (`Open` + `Back to A-101` button return, `Scale ▸`, `Fit to drawing`, `Align ▸`, `Remove`), Empty layout quiet overlay (`This layout is empty.` + `Add view`), Navigator row menus, right-drag (>10 px does nothing), `Shift+F10` + arrows + `Esc`, and browser context menu suppressed everywhere outside inputs. | Pass | `handoff/shots/T33/6-rmb-layout-view.png` |
| 7. 1280 × 720, dark theme, edge clamping | Opened wall corner context menu + `Select the same ▸` submenu at `1280 × 720` in dark theme: both main menu and submenu clamped 100% inside `[0, 1280] × [0, 720]` with 0 clipping and 0 console errors. | Pass | `handoff/shots/T33/7-rmb-1280-dark.png` |

## What we tried to break (and fixed)

- **`Select the same ▸ Same type` on default-composite walls:** First pass checked raw `el.type`, which is `undefined` when an element inherits its default composite. Switched `selectSame`, `Same type` menu gating, and `pickUp` to resolve `app.resolve(el).type` so default and explicit types always match and copy/paste cleanly.
- **Opening section via 1-click `#say` button left Section draw tool active:** First pass didn't stop the running `section.draw` tool inside `openSection()`, leaving the Section properties panel open over the newly opened section. Fixed by stopping any active tool in `openSection()`.
- **Auto-focus ring on mouse right-click:** First pass focused row 0 on open, putting a blue focus outline on the top item on mouse right-click. Removed mount auto-focus (keyboard `ArrowDown`/`ArrowUp`/first-letter still work immediately from the menu) and used quiet `--hover` highlight.
- **American spelling in layout `Align ▸`:** Changed `Center` → `Centre` to match `Centre again` and door `Centre`.
- **Module boundary & first-download budget:** Moved generic capabilities (`Composite`, `Add/Take away an area`, `looks` `Open`/`Send to layout`) into lazy `ui/context.tsx`, shared `openingMenu` in `core/edit/openings.ts` and `cloneInto` in `core/command/list.ts`, and split `.tolay` / `.ctx-menu` CSS into lazy stylesheets. Zero element kind names appear in `core/`, `draw/`, `view3d/`, `ui/context.tsx`, `ui/to-layout.tsx`, or `sheet/layout.ts`.

## What wasn't tried / still weak

- **Cross-tab paste between two live browser windows:** `edit.paste` cross-project fallback (missing composite/layer fallback + hosted opening remapping + 1 undo) is verified in `app/tests/t33.test.ts` and `localStorage` (`bim-studio.clip`) round-trip is wired, though in Chromium we tested cross-storey paste inside one tab rather than two simultaneous tabs.
- **Long wall-corner menu height at 1280 × 720:** When a wall sits in a group, over a slab, and is right-clicked on a corner node, combining spot actions + wall actions + `Below this` + transforms + `Layer` + `Group` reaches ~20 compact rows (~560 px tall). It fits cleanly inside `1280 × 720` with zero overflow, though it exceeds the rough "about ten lines" ideal for that maximally stacked case.
- **Git check script:** This AI Studio container has no `.git` directory, so `npm run check T33` could not run git diff validation; typecheck, production build + `size.mjs`, full Vitest suite, and boundary grep were all run directly.

## Size, contracts, and checks

- **`contracts.ts` additions (add-only, zero changes to existing types):**
  - `ContextActionSpec` union type (declarative module right-click items)
  - `HostMenuSpec` interface (declarative host-element right-click placement items)
  - Optional `contextMenu?: readonly ContextActionSpec[]` and `onHostMenu?: HostMenuSpec` on `ModuleSpec`
- **First download (`NODE_ENV=production npm run build --workspace=bim-studio`):** **`172.7 of 180 KB`** (`5.3 KB` CSS + `167.4 KB` JS; lazy chunks: `to-layout` `2.0 KB` + `0.4 KB` CSS, `layout` `2.1 KB`, `context` `5.8 KB` + `0.2 KB` CSS). Note: running `vite build` without `NODE_ENV=production` in this container includes `jsx-dev-runtime` (`176.0 KB` vs T8's `173.8 KB` in the same dev env; clean prod build is `172.7 KB`).
- **Types & Lint (`tsc --noEmit` / `lint_applet`):** 0 errors.
- **Tests (`vitest`):** 155/155 pass (`tests/t33.test.ts` 5/5 pass; `tests/story.test.ts` 9/9 pass standalone at 14.21 ms median edit for 900 walls).

## If I were Claude, I would reject this for:

- **Wall-corner menu line count when grouped and overlapping:** At a wall corner that is also part of a group and overlaps a slab, showing all requested items (node spot actions + wall actions + `Below this` + Move/Copy/Rotate/Mirror + Select same/Copy settings + Layer/Hide/Lock + Ungroup/Edit in group + Show in 3D/Settings/Delete) produces ~20 rows. Every single line works and stays inside `1280 × 720`, but if strict ~10-line brevity is preferred over showing every listed row flat, transforms or layer actions could be trimmed/grouped in a follow-up.
- **Container `NODE_ENV=development` build delta:** Under `NODE_ENV=production` first download is `172.7 KB` (well under `180 KB`), whereas under this container's default `NODE_ENV=development` it measured `176.0 KB` (+2.2 KB over T8's dev-env `173.8 KB`). Worth confirming `size.mjs` on Claude's clean production environment (`<= +2.0 KB`).
