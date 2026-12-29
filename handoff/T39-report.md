# T39 report — Turn all the way round in 3D, also below the ground

## What changed

- **Full-sphere 3D and isometric orbit (`-88°` to `88°`)**:
  - `app/src/view3d/orbit.ts`: unified camera basis `axes(o)` (`r`, `up`, `back`) with zero division by `sin(up)`; `orbit()`, `turnTo()`, `pan()`, `zoomAt()`, `groundAt()`, and `nextCorner(..., below)`. Pan moves 1:1 in the screen plane at every angle (above, horizon `0°`, and below). `groundAt` returns `null` on horizon/sky, and `zoomAt` falls back cleanly to keeping the point at turning-point distance under the pointer.
  - `app/src/view3d/cameras.ts`: aims at `[centre[0], centre[1], centreZ ?? EYE]` (omitted `centreZ` stays `1200` for legacy views).
  - `app/src/ui/space.ts`, `app/src/ui/stage.tsx`: kept all 3D camera math (`orbit`, `pan`, `zoomAt`, `turnTo`, `nextCorner`, `pivot3d`, `fitView`, `hitPoint`) in lazy-loaded `space.ts` so `view3d/orbit.ts` does not inflate the first download. Middle-drag orbit pivots around selection 3D middle, else pointer 3D surface hit (`pickAt`), else visible model 3D middle (including below ground), else current target. `Home` / double middle click `fit()` includes elements below ground at any angle.
- **Ground modes and below-ground lighting**:
  - `app/src/view3d/surroundings.ts`, `app/src/view3d/scene.ts`: `scene.ground` supports `'solid'`, `'see-through'` (semi-transparent plane with `depthWrite: false, renderOrder: 2` so below-ground elements shine through quietly), and `'off'`, with backwards-compatible normalization of legacy booleans (`true` → `'solid'`, `false` → `'off'`). Whenever the camera drops below `groundLevel`, the ground plane hides automatically and a soft unshadowed underside directional light illuminates undersides so they are not black.
  - Picking in `scene.ts` only blocks elements below `groundLevel` when ground is `'solid'` and the camera is above `groundLevel`.
- **UI controls and shortcuts**:
  - `app/src/ui/docks.tsx`, `app/src/ui/keys.tsx`, `app/src/ui/settings.tsx`, `design/ui.md`: added 3D/Iso-only `Ground` control in the bottom dock (`Solid` / `See-through` / `Off`, one undo step per project); replaced the Settings switch with a 3-way segmented control while keeping `Ground level` (default `-300`) in Settings; bound `Shift+F3` (straight below `-88°`, press again to return to previous view) and `Shift+F4` (true isometric corners from below `-35.264°`, press again to step corners).
- **Saved views and layouts**:
  - `app/src/core/command/list.ts`, `app/src/sheet/view.ts`, `app/src/sheet/layout.ts`, `app/src/sheet/canvas.ts`, `app/src/sheet/publish.ts`, `app/src/ui/lists.tsx`, `app/src/ui/to-layout.tsx`, `app/src/ui/sheet.tsx`, `app/src/ui/context.tsx`: saved views and placed layout views remember optional `centreZ`; rewrote `perspectiveProject`, `perspectiveFit`, `extent`, and `panned` in camera basis `(r, up, back)` without `sin(u)` division (above `+3°`, `perspectiveFit` slides the target along the sight ray to `z = EYE` so camera position and framing stay identical for legacy callers without `centreZ`, while horizon and below-ground views keep full 3D `centreZ`).

## Additions in `app/src/contracts.ts`

Only additions (no existing meanings changed):

1. Added `export type GroundLook = 'solid' | 'see-through' | 'off';`.
2. Added optional `readonly centreZ?: Mm;` to `ViewRecord`, `PlacedView`, and `ViewState` (omitted means `1200`).
3. Widened `SettingKeys['scene.ground']` and `SceneLook['ground']` from `boolean` to `GroundLook | boolean` so existing project files with boolean values remain valid.
4. Updated the comment on `Orbit.up` to reflect `-88 to 88`.

## Automated checks

- **Types (`tsc --noEmit`)**: pass.
- **Build & first download**: **174.1 of 180 KB** (**+0.1 KB** over the 174.0 KB T34b baseline; budget ≤ +0.3 KB).
- **Unit tests**: 170 of 172 passed across 28 files, including all **8 new tests in `app/tests/t39.test.ts`** (1°-step sweep from `+60°` through exact `0°` to `-60°` in 3D and Iso; footing `-1500` pivot invariance; 1:1 screen-plane pan at `+32°`, `0°`, `-32°`, `-88°`; horizon and below-ground pointer zoom; `F4` / `Shift+F4` corners; legacy view without `centreZ` and legacy boolean `scene.ground` + undo; `perspectiveFit`/`extent`/`panned` at `-32°`, `0°`, `-88°`; 300 walls × 3 storeys orbit/pan/zoom < 16 ms) and all T34b framing tests.
  - **Honest note on timing tests in this container**: the two pre-existing 300-wall edit/preview timing tests (`tests/tool.test.ts` "the preview stays within a frame with 300 walls" and `tests/story.test.ts` "300 walls on each of 3 storeys: single edit stays under 16 ms") measured ~17–20 ms against the 16 ms assertion under the cloud container's CPU; no files in `store`, `derive`, `edit`, `tool`, or `modules` were touched by T39.

## Live browser check (Chromium at `http://localhost:3000`)

Tried in headless Chromium at **1280 × 720 (light theme)** and **1440 × 900 (dark theme)** with **0 console errors and 0 page errors**:

1. Set `Ground level` to `0`, created a 6 × 4.5 m room, central column down to `-1500`, and footing slab at `-1500` (400 mm thick).
2. In 3D (`F3`), dragged `Shift + middle mouse` smoothly from above (`+32°`) down to exact horizon (`0°`), zoomed at the horizon, and continued below ground (`-30°`): no jump or flip, building stayed upright, ground disappeared automatically below `z = 0`, and undersides were clearly lit (not black).
3. Below ground: clicked the footing (`sl7`) to select it, orbited around it (`0.00 px` drift of the footing's 3D middle), clicked its side handle and pulled it (`x0: 2000 → 1835.9`), and right-clicked it (12-item context menu opened).
4. Tested `Shift+F3` (`-41°` → `-88°` → restored `-41°`), `Shift+F4` (`225°/-35.264°` → `315°/-35.264°`), and `Home` Fit (framed room + footing below ground).
5. From above ground, switched the bottom-dock `Ground` button through `See-through`, `Off`, and `Solid`: the footing shone quietly through the semi-transparent ground in `See-through`, clicked and selected the footing in `See-through` and `Off`, and was blocked from selection under `Solid`.
6. Sent a view from below (`up = -30°`) via `To layout` → `A3`: verified the A3 layout rendered the room, column, and footing whole, upright, clearly lit, and centered with ~5 mm margins.

**Not tried**: physical mouse-wheel/trackpad feel on desktop hardware, exporting and opening the printed PDF in an external PDF viewer, or opening a pre-existing `.bim` file saved on disk from an earlier version (covered by unit tests for omitted `centreZ` and legacy boolean `scene.ground`).
