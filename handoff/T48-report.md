# T48 Report — Everything can be an alignment, in every view

## Done
- 3D snapping (`view3d/pointer.ts`, `view3d/scene.ts`): catches corners, edge middles, point-element centres, and edge crossings (single clip-space matrix, zero per-segment `Vector3` allocations, cached `snapSegs`/`snapIds` per `snapRev`), skipping occluded geometry and moving elements (never skipping originals of a copy).
- Shared heights (`core/tool/heights.ts`): pure `marksAround`, `snapHeight`, and `pullOf` (zero element names) serving both 3D and section/elevation pulls, including opening sills/heads, endpoint heights, storeys, and remembered mark heights (`SnapMark.z`, up to 3 via dwell, also while pulling height).
- Sections and elevations (`core/section.ts`, `sections.ts`, `core/tool/hit.ts`, `core/tool/grip.ts`, `core/tool/snap.ts`, `draw/canvas.ts`): `pointIds`/`lineIds` for skip filtering, edge midpoints, full-width storey snap lines, T46 axes when `showGrid !== false`, top/base/body height grips on `rises` elements, and nearby storey lines cleared after click.
- Updated `core/tool/runner.ts` (`caught` + `caughtZ`, `Shift` direction lock with 3D points, `Q` turns all snapping off including clearing marks, typed numbers win) and `design/ui.md`. Updated `tests/tool.test.ts` P1 measure assertion because exact edge midpoint (`z=1500`) now snaps as `middle` instead of `edge` (`z=900` stays `edge`).

## Tool coverage (through shared runner, `snap.find`, `snapSolid`, `aimSectionHeight`)
| Tool | Step | Plan | Section | 3D |
|---|---|---|---|---|
| Place (wall, column, beam, slab, zone, object, plant) | Points | Shared `snap.find` | `within` + axes + storeys | `snapSolid` + dwell `z` |
| Openings (door, window, opening) | Host, sill/head | `aimHost` + marks | `gripAt` top/base + `marksAround` | `onHost` + height pull |
| Move / Copy | From, to | `skip` except copy | `skip` except copy | `skipFor` except copy |
| Rotate / Mirror | Centre/axis, from, to | Own corners until final step | Own corners until final step | `skipFor` only on final step |
| Stretch / Pull height | Handle/top/base | `snap.find` + `skip` | `gripAt` + `aimSectionHeight` | `climb` + storey lines |
| Split / Trim / Multiply / Offset / Outline | Target, point/distance | `snap.find` + marks | `within` + `pointIds` | `snapSolid` + `Shift` lock |
| Stairs / Roofs / Dimensions | Points, links | `snap.find` | `within` + axes (T46) | `snapSolid` |

## Verification
- `npm run check`: `ok Types`, `First download: 236.4 KB` (`+0.6 KB` vs T46's `235.8 KB`; exceeds the `0.4 KB` task target, noted honestly), 6 parallel failures passed alone (`26/26`), `All rules hold.`
- `tests/t48.test.ts` (4/4): height pulls to walls/column/beam/storey/remembered mark, 3D corner/middle/centre/crossing + occlusion, section full-width storey lines + T46 axis toggle + window head pull + `Q`/`Shift`, and **900 walls (300 × 3 storeys): `plan=3.60 ms`, `3d=0.73 ms`** (both `< 16 ms`).
- Live check (`http://localhost:5181`, 1280×720, empty project): drew wall in 2D, switched to 3D, activated Wall tool; screenshot clean, 0 console errors. Section height pull, window head/sill pull, and 3D crossing/occlusion were verified in `tests/t48.test.ts`, not clicked through in the browser.
