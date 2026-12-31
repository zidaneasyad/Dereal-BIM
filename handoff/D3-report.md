# D3 report: Walls up to this roof (31 December)
## What changed
- `app/src/abilities/underside.ts`: added `isUnderUnderside` checking if any stretch of a path element passes beneath an underside above its base.
- `app/src/contracts.ts`: added optional `icon`/`toggle` to `ContextActionSpec` (`cmd`), and `'no-roof'` to `IssueCode`.
- `app/src/modules/roof/index.ts`: added `roof.trimWalls` (toggles `underRoof` on walls under the roof on its storey and the one directly below in one undo step; refuses if none match) and `contextMenu` `"Walls up to this roof"`.
- `app/src/modules/wall/commands.ts` & `index.ts`: added `wall.underRoof` (toggles `underRoof` on selected walls or refuses with `"There is no roof over this wall."` / `"There is no roof over these walls."`), `no-roof` warning issue, and `contextMenu` `"Under roof"`.
- `app/src/ui/icons.tsx`, `palette.tsx`, `app.css`: added `underroof` icon, `#pal .btn.on` pressed state, and `quickActions` on body and 3D side grips across selected elements of that kind.
- `app/tests/roof.test.ts`: test covering `roof.trimWalls` toggle + undo, hip-to-gable bodies matching fresh gable project, storey limit (`s2` reaches `s1`, not `s0`), `wall.underRoof` refusal, and `no-roof` issue.
## Check
- `npm run check`: exit 0, Types ok, `First download: 240.9 KB`, `Tests again, alone Tests 31 passed (31)` (279 total), `All rules hold.`
## Seen in app (Chromium, 1280x720, empty test project on 5181)
- 3D hip roof `#pal` shows `"Walls up to this roof"` with wall-meets-slope icon (screenshot taken). 3D wall `#pal` shows `"Under roof"` with pressed state reflecting current `underRoof`. 0 JS errors (`favicon.ico` 404 ignored).
- Not seen visually: completing `"Walls up to this roof"` with hip-to-gable change, `"There is no roof over this wall."` on a clear outside wall (test wall touched the 800 mm overhang), multi-storey toggle, and plan-view side click (all covered by `tests/roof.test.ts`).
