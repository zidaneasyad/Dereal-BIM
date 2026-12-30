# T9 report

- **Shortcuts:** Measuring tape runs on `M` (hand-drawn icon beside Select in top dock); Dimension moved to `J` (`ui/tools.tsx`, `ui/keys.tsx`, `design/ui.md`). `J` was free.
- **Core & runner reuse:** Added pure `core/tool/measure.ts` (`measureTool`, `measureSummary`, `measure3d`) registered in `modifyTools` (filtered out of Modify dock via `t.command`). Reuses the standard runner for snaps, Shift lock, tracker, typed lengths, `Backspace` (pops one point), and `Esc` twice (clears points, then leaves). Zero store changes while measuring.
- **Display & conversion:** Lazy-loaded `ui/measure.ts` paints segments, quiet horizontal/vertical/angle legs, total, closed perimeter/area, and 3D true/flat/height (`Δz`) via `setMeasurePainter()` in `draw/canvas.ts` and `ui/space.ts`. `Enter` converts to linked `dimension.draw` commands in one undo step (refuses in 3D with one sentence). Units follow Settings.
- **Visual check (1280×720, port 5181, `handoff/shots/T9/1-measure-plan.png`):** Verified Measure icon beside Select (`M`), Dimension tooltip (`J`), active triangle measurement with segment labels, helper legs, angle, total, `Esc` twice leaving Undo disabled, zero console errors. Dev server stopped afterward.
- **Tests:** Added tests in `tests/tool.test.ts` for the 3000–4000–5000 closed triangle (perimeter `12000`, area `6.00 m²`), 3D diagonal 4000×3000×2800 (`5730.6`, flat `5000`, height `2800`), zero store edits, `Backspace`/`Esc` twice, and linked dimensions following a moved wall + undo. `tool.test.ts` 8/8 passed (300-wall preview median `10.9 ms`), `tsc --noEmit` clean.
- **Not tried visually:** 3D corner snapping in the browser, section floor-to-floor measuring, `Enter` linked-dimension conversion via keyboard in the browser, and closed triangle area pill (screenshot caught before closing click; covered by unit test).
- **First download:** `178.0 KB` → `178.7 KB` of `180 KB` (`<= 179 KB` target).
- **`contracts.ts`:** unchanged.
- **If I were Claude, I would check:** clicking walls in 3D/Iso to confirm `Δz` corner snapping and pressing `Enter` in plan/section to turn a closed loop into linked dimensions.
