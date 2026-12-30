# T42 report

## Works and tested
- Plan room label has toggleable lines (name, number, floor, ceiling, clear height, area, perimeter, finish), defaults to name, floor (`±0.00` with target sign), and area, reads `floorTop` and `underside` (sunken slab `-0.05` updates to `±0.00`, sloped roof shows range, manual override replaces with `(own)` + `Auto`).
- Section labels appear automatically inside cut rooms (name + floor triangle, no outline, no area), stay off elevations, follow line edits/crops, handle narrow fallback and split cuts, move per section via `section.roomLabel` without altering plan or other sections, and hide via section/view `roomLabels`.
- Old v1 zones migrate to keep name, number, finish, and area on and section labels off.
- `tests/t42.test.ts` (3/3), `tests/elements.test.ts` (9/9), `tests/t33.test.ts` (5/5) pass; `npm run check` passes (`ok Types`, `First download: 183.9 of 188 KB`, `Tests again, alone 12 passed`, `All rules hold.`).
- 20-room divider-wall move timing (after `byOffer` index in `derive.ts`, hoisted `floorTop` lookup, and `ask.of(el.id, 'room')` reuse in `zone.plan`): median `14.1 ms` (`13.7` to `14.4 ms`).

## Seen in the app (port 5181, empty project)
- Plan label shows `Ruang`, target sign cleanly left of `±0.00`, and `10.90 m²`; left panel `Label` group shows all plan, section, ceiling style, and override controls.
- Section `Potongan A-A` shows `Ruang` and `▽ ±0.00` with no outline and no area.
- Fixed two issues found in the first browser pass: missing `Switch` import in `nav-settings.tsx` and missing anchor `paper` parameter on `planLevelSign` causing overlap. Navigator section settings now open cleanly with the `Room labels` toggle (label truncates to `Room lab...` in the narrow popover).

## Not tried
- Layout A3 PDF export inspection in browser (covered only by shared drawing output path) and interactive click-to-move room label dragging in section.
