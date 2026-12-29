# T35 report

## Part A — Built-in master as data
- Done: added `MasterRecord` (plus `MasterAnchor`, `MasterMargins`, `MasterLogo`, `MasterNumbering`), `SheetRecord.master`, and `Stage` `'master'` in `contracts.ts`; `.denah` support in `file/format.ts` & `core/store.ts`.
- New lazy `sheet/master.ts`: `BUILTIN_MASTER` (`m-default`) + `BUILTIN_ELEMENTS` (frame, rules, 7 label/field text pairs with linear anchor transforms and `fitTo`), `resolveMaster`, `masterFrameRect`, `masterDrawingArea`, `masterOps`; removed hardcoded `titleBlock()` from `sheet/paper.ts`.
- Updated `sheet/view.ts`, `sheet/layout.ts`, `sheet/canvas.ts`, and `ui/to-layout.tsx` to render and lay out through `sheet/master.ts`.
- Check: Types ok, Build & size ok (`177.7 of 180 KB`, `+0.1 KB`), all tests pass including `tests/t35a.test.ts` (3/3: exact A4P/A3/A1 parity within 0.001 mm, vector PDF text, right-edge scaling, `.denah` round-trip).
- Tried in browser (`localhost:5181`, new project): sent wall plan to A3 layout, frame/title strip/placed view rendered cleanly with 0 console errors. Not tried in browser: A4/A1 PDF export visually (covered by `t35a.test.ts`).

## Part B — Make and edit masters
- Done: enabled `line`, `fill`, and `text` on master stories (`core/command/run.ts`, `modules/text`, `line`, `fill`, `core/tool/runner.ts`); added lazy `masterCommands()` (`sheet.master`, `master.new`, `master.update`, `master.delete`, `master.import`) in `sheet/master.ts` + `ensureMasterCommands` so first download stays under 180 KB.
- New lazy `ui/master.tsx` (`MasterPanel`, `MasterThumb`, `MastersList`, logo downscaling/SVG rasterization `<= 1 MB`, 9-point anchor grid, field chips, numbering, copy/paste/save-standard) + lazy `masterHooks` in `ui/state.tsx`, `draw/canvas.ts`, `ui/stage.tsx`, `ui/navigator.tsx` (folded Masters sub-group + inline replacement picker on delete), `ui/sheet.tsx` (MasterThumb switcher), `ui/context.tsx` (`Edit master`), `ui/to-layout.tsx`.
- Check: Types ok, Build & size ok (`179.1 of 180 KB`, `+1.5 KB` vs pre-T35; slightly above 1 KB target due to `list.ts` master numbering, `canvas.ts`/`stage.tsx` hooks, and `modules/` paper settings), all tests pass including `tests/t35b.test.ts` (2/2).
- Tried in browser (`localhost:5181`, new project): expanded Masters, duplicated Built-in, drew line, switched layout via thumbnail, verified right-click `Edit master`; fixed 3 issues found (`within.at`, Built-in duplicate `area`, thumbnail button label/bg). Not tried in browser: logo file upload and dark mode visually.

## Part C — Fields, numbering, and portable masters
- Done: all 14 built-in fields (`project`, `client`, `address`, `architect`, `drawnBy`, `checked`, `number`, `name`/`drawing`, `scale`, `date`, `revision`, `sheetOf`, graphic `{north}`/`{scaleBar}`) + arbitrary custom fields (`{Dosen}`) in `sheet/master.ts`; `missingFields` flags empty fields in `ui/sheet.tsx`.
- Numbering: `sheet.new` uses the master's `numbering` (`prefix`, `start`, `step`, `pad`); `renumberLayouts()` in `ui/master.tsx` uses a temp-name pass inside one atomic undo batch to avoid swap collisions after reordering.
- Portable masters: `master.import` (`Copy master`, `Paste master`, `Save as standard` via `bim-studio.master-std`), wired into `ui/home.tsx` `onNew` via lazy `masterUi.call(applyStandardMaster)`.
- Check: Types ok, Build & size ok (`179.1 of 180 KB`, `+1.5 KB` vs pre-T35), all tests pass including `tests/t35c.test.ts` (3/3).
- Tried in browser (`localhost:5181`, new project): added `{Dosen}`, set prefix `S-`, Copy/Paste master, switched layout to it, filled `Dosen` -> rendered on sheet & cleared from `Empty:`, 0 console errors; fixed `MasterThumb` inline fill/stroke (`.tolay`-scoped CSS was rendering black boxes). Not tried in browser: PDF export of custom fields/logo, standard master across project reload, and dark mode visually.
