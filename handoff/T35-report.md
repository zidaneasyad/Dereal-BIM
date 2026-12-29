# T35 report

## Part A — Built-in master as data
- Done: added `MasterRecord` (plus `MasterAnchor`, `MasterMargins`, `MasterLogo`, `MasterNumbering`), `SheetRecord.master`, and `Stage` `'master'` in `contracts.ts`; `.denah` support in `file/format.ts` & `core/store.ts`.
- New lazy `sheet/master.ts`: `BUILTIN_MASTER` (`m-default`) + `BUILTIN_ELEMENTS` (frame, rules, 7 label/field text pairs with linear anchor transforms and `fitTo`), `resolveMaster`, `masterFrameRect`, `masterDrawingArea`, `masterOps`; removed hardcoded `titleBlock()` from `sheet/paper.ts`.
- Updated `sheet/view.ts`, `sheet/layout.ts`, `sheet/canvas.ts`, and `ui/to-layout.tsx` to render and lay out through `sheet/master.ts`.
- Check: Types ok, Build & size ok (`177.7 of 180 KB`, `+0.1 KB`), all tests pass including `tests/t35a.test.ts` (3/3: exact A4P/A3/A1 parity within 0.001 mm, vector PDF text, right-edge scaling, `.denah` round-trip).
- Tried in browser (`localhost:5181`, new project): sent wall plan to A3 layout, frame/title strip/placed view rendered cleanly with 0 console errors. Not tried in browser: A4/A1 PDF export visually (covered by `t35a.test.ts`).
