# D2 Repair Report

## Done
- **3D bubble occlusion** (`view3d/pointer.ts`, `view3d/scene.ts`, `view3d/index.ts`, `ui/space.ts`): added early-exit `occluded()` and `isOccluded3d()` respecting cuts and ground plane. Datum bubbles whose centre (`zLvl + 5`) lies behind a solid are skipped before drawing.
- **Several selected, one height** (`core/tool/heights.ts`, `ui/space.ts`): added `pullMany()` to move the clicked element and every other selected element whose top (or base) sits within 1 mm of that height together in one undo step, skipping all co-moving ids from snapping. With groups suspended and one selected, only that one moves.

## Verification
- `tests/d2.test.ts` (2/2): occluded bubble behind wall returns `true`, in front `false`, **40 bubbles + 300 walls ran in `4.24 ms`** (`< 16 ms`); `pullMany` moves both 3500 walls to 4000 in one undo step, ignores 2500 wall, single selection moves only one.
- `npm run check`: `ok Types`, `First download: 236.5 KB` (`+0.1 KB` vs T48's `236.4 KB`), 6 parallel failures passed alone (`26/26`), `All rules hold.`
- Live check (`http://localhost:5181`, 1280×720, empty project): placed grid set and wall, switched to 3D with Grid on; bubbles `B`, `B`, `C` behind the wall are hidden while visible ones stay crisp; 0 console errors.

## Not tried
- Orbiting live with 40 bubbles and 300 walls in the browser, and pulling grouped wall heights in a live section view (verified via `tests/d2.test.ts`).
