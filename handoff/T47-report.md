# T47 Report
- Added 28 hand-drawn 24x24 plan-language SVG mode icons in `app/src/ui/icons.tsx` (`beamcols`, `poly`, `inroom`, `cuthole`, `col1`, `colgrid`, `grid1`, `gridset`, `openplace`, `open1`, `openrow`, `stair1`, `stairl`, `stairu`, `stairu4`, `dimchain`, `dimpts`, `mulrow`, `mulgrid`, `mularound`, `splitpt`, `splitln`, `splitx`, `trim1`, `trimcorner`, `estraight`, `hstep`, `hlevel`) and exported `methodIcon(spec)` (checks `spec.id` before `spec.mode`).
- Updated `Methods()` in `app/src/ui/panel.tsx` to use `methodIcon`, so every multi-mode drawing/edit tool renders equal-width icon-only buttons with `aria-label` and hover `data-tip`.
- Added a grouped real-`hatch()` pattern grid popover (`Cut`, `Seen`, and `Own` hatches) for fill `pattern` in `app/src/ui/panel.tsx` and styled it in `app/src/ui/app.css`.
- Added `app/tests/t47.test.ts` verifying every tool with >= 2 ways has a mapped icon present in `ui/icons.tsx`; updated `AGENTS.md` (1 line under Look) and `design/ui.md` (section 8).
- Verified: `tests/t47.test.ts` (1/1), `npm run check` (`ok Types`, build `234.4 KB`, `Tests again, alone 24/24`, `All rules hold.`).
- Live app (`http://localhost:5181`, 1280x720, empty project): checked `Slab`, `Beam`, and `Stair` panels (all icon-only buttons with names, 0 JS errors; only `favicon.ico` 404). Screenshot saved via Playwright as `t47-slab.png`.
- Not tried: dark theme screenshot, Fill pattern popover click-through in browser (code uses existing `hatch()` + `GREYS`).
