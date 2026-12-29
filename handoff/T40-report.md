# T40 report

## Part A — Walls let go
- Done: `attached: Attached` (`boolean | readonly Id[]`) on `edit.stretch`, `edit.addCorner`, `edit.removeCorner`, `edit.roundCorner`, `edit.chamferCorner`, `edit.curveEdge`; tool runner computes `attached` from working group + `suspended` (ungrouped/suspended = `false`, working group = `whole` group ids only; other groups never follow). Same in 3D (`ui/space.ts`) and Properties Length (`ui/panel.tsx`).
- UI: `"Move with its neighbours"` / `"Move only this one"` at 2nd place in node/side palette and right-click menu; soft pre-click accent halo on followers in plan (`draw/canvas.ts`) and 3D (`ui/space.ts`).
- `contracts.ts` additions: `Attached` type, optional `ToolInput.attached`, widened `EditApi` `attached?: Attached`.
- Old tests changed: `tests/tool.test.ts` — ungrouped stretch now asserts neighbour stays put; added grouped case for stretch + `roundCorner` per T40. New: `tests/t40a.test.ts` (all 4 pass).
- Check: Types ok, Build & size ok (`175.0 of 180 KB`, +0.9 KB), all functional tests pass (`story.test.ts` 300-walls-x-3-storeys timing hit 17.99 ms vs 16 ms on cloud VM, untouched by Part A).
- Tried in Chromium (1280x720): 4-wall room grouped pull + soft hover halo + `"Move only this one"`, suspended pull-apart + clean open ends + `"Move with its neighbours"` in node palette & right-click menu, 0 errors. Not tried in browser: 3D view & dark mode visually (covered by code + unit tests).

## Part B — Align by hovering
- Done: `SnapMark`/`SnapHit` (`guides`, `label`, `lookAt`)/`SnapOptions` (`marks`, `prefer`)/`ToolState.hoverMarks` in `contracts.ts`; `markAt`/`markLines`, node level/upright/in-line/square, line extend/parallel/square, crossings, real-point priority, hysteresis, and exact Shift line-intersection in `core/tool/snap.ts`.
- Runner (`core/tool/runner.ts`): 250 ms single-timeout dwell (also with Shift, first point, and doors via `aimHost`), max 3 marks with oldest eviction, re-hover toggle, `Esc` clears marks first, magnet off clears marks; drawn in plan (`draw/canvas.ts`), 3D (`ui/space.ts`), and layouts (`sheet/canvas.ts`).
- Check: Types ok, Build & size ok (`176.6 of 180 KB`, +1.6 KB; slightly above 1 KB target due to snap/mark/sheet support), `tests/t40b.test.ts` (4/4 pass); `section.test.ts` & `tool.test.ts` 300-wall timing tests passed when run alone (`79.8 ms` / `13.5 ms` middle).
- Tried in browser (`localhost:5181`, new project): hover-marked corner + dotted horizontal line, 2-mark crossing with both dotted lines, and Shift lock intersecting a slanted wall, 0 console errors. Not tried in browser: 3D, sections, trace, layouts, and dark mode visually.
