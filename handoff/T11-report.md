# T11 report (31 December)
## Part 1: Columns and beams on axes
- `app/src/contracts.ts`: added `LinkDef.label` for panel display and `followed?: boolean` on `follow()`.
- `app/src/abilities/datum.ts`: added `compareAxisLabels`, `axisLinks`, `findAxesAt`, and `syncAxisLinks` (2-axis crossing with offset and rotation; 1-axis rigid move/turn ignoring collinear bubble stretch; relink on direct drop, keep when moved with its axis).
- `app/src/core/command/run.ts`, `list.ts`, `store.ts`: bounded 4-pass follow loop (one `tx` per pass) so cycles never hang; added `edit.unlink`; skipped recursive `freeze()` on ephemeral drafts.
- `app/src/modules/{column,beam,slab}/index.ts`: linked columns (`axis`) and beam ends (`start`/`end`) to datum axes; cached `g` on `placed` (beam also caches `R`/`L` and skips `pushEdges` on single segments); early-exit `slab.follow` when no following slabs exist.
- `app/src/ui/panel.tsx`: renders named link rows (`"On C and 1"` / `"Free"`) with `"Let go"`.
- `app/tests/t11-axes.test.ts`: 6 tests covering crossings, move/`grid.spacing`/live preview, dimension follow, single-axis turn/stretch, pull-off + undo twice, re-link on drop, `edit.unlink`, delete axis, old file reopen, cycle safety, and 40 columns + 40 beams perf (`median=14.74 ms`, last two steps `11.67 ms` and `11.05 ms`).
## Check
- `npm run check`: exit 0, Types ok, `First download: 243.0 KB` (+2.1 KB from 240.9 KB; 0.1 KB over T11's 2 KB note), `Tests again, alone Tests 40 passed (40)` (285 total), `All rules hold.`
## Seen in app (Chromium, 1280x720, empty test project on 5181)
- Grid set + columns + beam: panel showed `Start: On C and 1` with `Let go` -> `Free` -> `Ctrl+Z` back to `On C and 1`; with groups suspended (`Alt+G`), Axis 1 live move screenshot (`Length 852`) showed the column and beam end following live. 0 JS errors (`favicon.ico` 404 ignored).
- Not seen visually: 3D drag, axis rotation, delete axis, old file reopen (covered by `tests/t11-axes.test.ts`).

## Part 2: Beam ends
- `app/src/abilities/frame.ts`: added `FrameMember` (`post` / `span`), `inOrNearLoop` (with exact circle & seam checks for round columns), `trimEndDist` (straight-segment fast path, deeper/equal T & L rules, Z overlap check), and `findPostAt`.
- `app/src/modules/column/index.ts` & `beam/index.ts`: both offer `'frame'`; beams link `hostStart`/`hostEnd` to point-shaped posts (`whenGone: 'let-go'`), follow post moves (refreshing axis links when pulled off axes), and trim solids, volume, `length`, and plan lines (reusing `build()`'s trim via `lastTrim` `WeakMap`).
- `app/src/core/derive.ts`: skipped self-reopen in `markAround` (`skipId` + `buildAbs`) and made `offerGrid` lazy per ability (keeping `'planCut'` eager).
- `app/tests/t11-beams.test.ts`: 5 tests (axis move + column resize 4200 -> 4100, round column radius trim, free post move/delete & pull-off-axis undo, deeper/higher/equal T & L beam junctions & Z separation, sloped beam true length).
- Check: `npm run check` Types ok, `First download: 245.1 KB` (+2.1 KB from Part 1), 289/290 passed while Chromium/5181 ran (`t38.test.ts` missed by 51 ms at 2051 ms), then `t38.test.ts` passed 9/9 alone (`1803 ms`); `t11-axes` perf `median=15.03 ms` (`13.69, 12.74 ms` last two). Rules ok.
- Seen in app (Chromium, 1280x720, empty test project on 5181): 3D screenshot shows the beam solid stopping flush against both column faces; hovered axis/top reference lines run to the column centres. 0 JS errors (`favicon.ico` 404 ignored).
- Not seen visually: resizing a column in the panel, beam-to-beam junctions, sloped beams, section cuts (all covered by `tests/t11-beams.test.ts`).
