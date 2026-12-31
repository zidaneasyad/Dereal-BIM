# T46 Report — The grid in every view

## Done
- Added `datum` ability (`app/src/abilities/datum.ts`) so plans, sections, elevations, 3D, and hidden-line PDF views read grid lines without naming the grid element.
- Grid module v2 (`app/src/modules/grid/index.ts`): `showOn` (`all | own | chosen`, default `all`, v1 files migrate to `own`), `showStories`, `secBubbles` (`top | bottom | both`, default `top`), and `grid.showOn` command.
- Sections and elevations (`core/section.ts`, `core/tool/runner.ts`, `modules/dimension/index.ts`): upright lines from lowest storey −800 to highest +1000, mirrored order from behind, linked section dimensions, and sideways axis drag mapped to plan.
- Per-view switch: `showGrid` on `ViewRecord`/`ViewState`, `view.grid` command, dock button, and Navigator `ViewSettings` toggle (on at first in plan/section/elevation, off in 3D).
- 3D/isometric and sheet output (`view3d/scene.ts`, `ui/space.ts`, `sheet/hidden-doc.ts`, `sheet/view.ts`): depth-tested lines lifted +5 mm above storey level and drawn before `scene.show`/`scene.repaint` so the ground plane does not swallow them; camera-driven bubbles with no loop; vector grid lines in layouts and PDFs.

## Verification
- `npm run check`: `ok Types`, `First download: 235.8 KB` (`+1.4 KB` vs T47's `234.4 KB`; exceeds the `0.4 KB` task target, noted honestly), `Tests` had 6 parallel failures that all passed alone (`26/26`), `All rules hold.`
- `tests/t46.test.ts` covers multi-storey sync, undo, section/elevation axes and dimensions, `grid.showOn`, `showGrid` reload, PDF vectors, v1 migration, and 20 axes/300 walls timing.
- Live check (`http://localhost:5181`, 1280×720, empty project): placed grid set, switched to 3D (default off), toggled Grid on, caught and fixed lines hidden under the ground disc and `setDatums` order; re-check screenshot shows all 1/2/3/A/B/C lines and bubbles cleanly. Console had only `favicon.ico` 404.

## Not tried manually in browser
- Multi-storey section/elevation mirroring, linked section dimension drag, layout/PDF export, and 3D occlusion behind walls were verified via `t46.test.ts`, not clicked through in the browser.
