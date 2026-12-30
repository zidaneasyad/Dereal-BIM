# T55 report

## Works and tested
- Added Pipette and Syringe tool (`edit.apply` optional `parts` arg + `cleanPicked` + `transferPlan` in `core/command/list.ts`), stripping `pointsAway` joint choices and per-element `info`/own text fields, resetting target overrides to defaults when source uses default, and leaving target position/length/doors/corners intact.
- Cross-kind transfer copies layer and compatible `type` only, refusing clearly (`"A door has nothing a slab can use."`). Multi-target applies skip locked layers cleanly and report how many were skipped.
- Added `TransferPart` and `ToolInput['settings'].kind` to `contracts.ts` (additions only). `ui/context.tsx` `"Copy settings"` / `"Paste settings"` now go through `edit.apply` and `session.picked`.
- Added hand-drawn `pick`, `syringe`, `tSize`, `tMat`, `tLook`, `tLayer` icons, custom pipette/syringe cursors, `Alt`/`Ctrl+Alt` modifier preview, top dock group + 4 switches, `Esc` step-back (Syringe -> Pipette -> Select), and `Enter` to draw picked kind.
- `tests/t55.test.ts` (3/3), `tests/edit.test.ts` (8/8), `tests/t33.test.ts` (5/5) pass. 30-wall syringe preview in 300-wall project: median `19.7 ms` vs plain `edit.settings` `26.7 ms` (T50 part 1 addresses this core derive cost).
- `npm run check`: `ok Types`, `First download: 200.9 KB`, `243/244` in parallel run; `tests/t38.test.ts` alone passed at `1765.6 ms`.

## Seen in the app (port 5181, empty project)
- Dock shows Pipette/Syringe group beside Select and Measure; clicking wall A picks and switches to Syringe; hovering wall B highlights it and shows the floating `Bata ringan 100` chip with 4 mini part icons; clicking applies cleanly; `Esc` steps back cleanly; zero console errors.
- Fixed dropdown overlapping the 4 transfer switches by hiding the switches bar while the Pipette/Syringe menu is open.

## Not tried
- Interactive visual check in 3D, section view, and cross-kind hover in the running app (covered in code/tests), and re-checking the dropdown fix visually.
