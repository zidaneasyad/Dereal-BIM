# T5 Report — Railings that also make fences and gates

Branch: `agy/T5` (started from `main` at `c964beb`).

## What changed

- **Railing and fence module (`app/src/modules/railing/index.ts`):**
  - Path element (`base: 'path'`) supporting straight, multi-segment, curved (`turns`), and sloped (`heights`) paths.
  - Five start styles in one `style` choice: `balcony` (1000 mm, balusters), `glass` (1050 mm, glass panel), `bars` (1000 mm, 4 horizontal bars), `fence` (1500 mm, wooden slats), and `panel` (1800 mm, solid concrete panel).
  - Customizable settings: `baseOffset`, `sideOffset`, `height`, `infill`, `postShape` (`square` / `round`), `postSize`, `postSpacing`, `railProfile` (`rectangle` / `round`), `railWidth`, `railHeight`, `bottomGap`, `material` (defaults to `m-hollow`), and `showPosts`.
  - Posts divide each segment evenly and always sit at ends, corners, and both sides of any fitting gate opening. Rails and infill split cleanly around fitting gates.
  - Plan look: thin double rail lines and solid square/round posts at 1:50 (`fine`); single centre line and solid posts at 1:100 (`merged`); dashed centre line when above the cut plane.
  - Quantities: `length` (net non-gate mm), `posts` (count), and `infillArea` (m²).
  - Commands: `railing.draw`, `railing.post` (`add`, `move`, `remove` one post by hand).
  - Tools: `railing.chain` (default, shortcut `H`), `railing.single`, `railing.curved`.
- **Gate module (`app/src/modules/gate/index.ts`):**
  - Opening element (`base: 'hole'`) hosted only on non-strip carriers (railings/fences); refuses walls, while doors and windows refuse railings.
  - Settings: `side`, `hinge`, `width`, `height` (`0` = same as railing), `leaf` (`single`, `double`, `sliding`), `thickness`, `angle`, `material` (`m-hollow`), and `mark`.
  - Plan look: gap in host, leaf outline (`fine`) or single line (`merged`), swing arc (`below`) or sliding track and arrow.
  - 3D solid: closed leaf prism(s) raised 40 mm off ground when height allows (two leaves with 6 mm centre gap for `double`; offset for `sliding`).
  - Commands via shared `openingCommands`: `gate.place`, `gate.flip`, `gate.hinge`, `gate.centre`, `gate.hold`, `gate.repeat`.
  - Tools via shared `openingTools`: `gate.place`, `gate.one-click`, `gate.row`.
- **Shared openings (`app/src/core/edit/openings.ts`):**
  - Added optional `OpenOpts` (`host: 'strip' | 'open'`, `hostPrompt`, `atPrompt`) so doors, windows, and openings stay limited to strip walls with identical behavior, while gates stay limited to open carriers like railings.
  - Added `open = false` parameter on `spotIn` (so single-segment railings treat their full length as clear even though `core/derive.ts` returns `null` from `clearRun` without a `strip`).
  - Added multi-segment `Hosting.axis` support in `spotIn` and `openingCommands` (cumulative `holeS` span, corner-crossing refusal, nearest-segment projection).
  - Kept zero quoted element kind names inside `src/core/edit/openings.ts` to satisfy `check.mjs`.
- **Material (`app/src/library/start.ts`):** Added `['m-hollow', 'Hollow besi', 840, 'solid', '#3d4147']`.
- **Dock, icon, and docs (`app/src/ui/tools.tsx`, `app/src/ui/icons.tsx`, `design/tool-trees.md`, `design/ui.md`):**
  - Placed **Gate** inside the Stair / Railing / Gate group in the top dock.
  - Added hand-drawn plan-language `gate` icon (thin fence lines, two solid posts, open leaf, swing arc).
  - Added Gate section, commands (`gate.place`, `gate.flip`), and icon table entry to the design docs.
- **Tests (`app/tests/railing.test.ts`):** Covers all 5 styles, curved and sloped railings, post spacing and `railing.post`, 20 m fence build timing, gate host checks + door/window compatibility, `single`/`double`/`sliding`, plan output checks, and shared editing (`move`, `copy`, `rotate`, `mirror`, `stretch` node and side, `addCorner`, `removeCorner`, `split`, `offset`, `group.make`/`release`, `delete`, undo).

## Bundle size (`node scripts/size.mjs`)

- `main` baseline (`c964beb`): `141.8 of 150 KB` (`first-Crha8VbI.js` 137.1 KB + `first-YHXTtPZL.css` 4.7 KB).
- `agy/T5`: **`147.0 of 150 KB`** (**`+5.2 KB`** over `main`, still 3.0 KB under the 150 KB app cap).
- Honest note on budget: `handoff/T5.md` asked for at most `+4.0 KB` (`145.8 KB`). Tuple-compacting settings and collapsing helpers moved the build from `147.1 KB` to `147.0 KB`. Because `core/module/find.ts` eagerly bundles every folder in `src/modules/` into `first-*.js`, adding both `railing` (~10 KB minified) and `gate` (~3 KB minified) plus multi-segment `openings.ts` leaves the total `+1.2 KB` above the `+4.0 KB` target unless `core/module/find.ts` gains lazy module loading or features are removed.

## Checks and tests

- `npm run check` (in `app/`): passed (`Types`, `Tests`, `Build and size: First download: 147.0 of 150 KB`, `All rules hold.`). All existing wall, door, window, opening, edit, sheet, and folder tests pass unchanged.
- `tests/railing.test.ts`: 5/5 tests pass. A 20 m `fence` builds in ~7 ms (budget: 60 ms).
- `npm run check T5`: reports zero code/type/test/size errors and zero edits outside T5's allowed list; the only 3 flagged items are pre-existing untracked review files written by Claude for earlier tasks (`handoff/T1-review.md`, `handoff/T2-review.md`, `handoff/T2-review-2.md`), which were left untouched.

## Known limit (file outside T5 scope)

- `app/src/core/edit/holes.ts` is not in T5's allowed files, so mouse-placing and mouse-pulling a gate (`hostAt`/`hostOf`/`seatOf`) still check `h.axis.length === 1`. `railing.chain` creates connected 1-segment legs whose shared corners drag together via `linksOf` and work end-to-end with mouse gate placement and pulling. Commands (`gate.place`, `gate.centre`, `gate.hold`, `gate.repeat`) and `spotIn` already work on single multi-segment railings too.

## Live browser test (port 5181, `dev:agy` stopped after check)

- **Errors:** `0` console errors and `0` page errors across loading, drawing, editing, 3D orbiting, and resizing.
- **What was tried and verified:**
  - Activated **Railing** (`h`), switched Style from `Balcony` to `Fence`, and drew a 2-segment L-shaped fence in `Chain` mode. Plan showed thin double rail lines and solid square posts at ends, corner, and evenly spaced along both legs.
  - Selected **Gate** from the Stair / Railing / Gate dock menu, placed a 1000 mm gate on the horizontal leg, and clicked downward for the opening side. Fence opened cleanly with two flanking posts, gate leaf, and swing arc.
  - Suspended groups, selected `RL-001` (`4163 mm`), moved the shared corner node `+543 mm` right to stretch `RL-001` to `4706 mm`. Both fence legs, posts, and Gate `G1` followed cleanly in plan.
  - Switched to **3D** and inspected the screenshot (`final_step_78.png`): both fence legs, posts, top/bottom rails, and vertical wood slats rendered cleanly with crisp ground shadows and no twisted, bowtie, or floating faces. The closed grey gate leaf solid sits cleanly between the two flanking gate posts.
  - Verified layout at `1440×900` and `1280×720` with zero overflow, clipping, or dock overlap.
- **Observations:**
  - Placing a gate near an auto-spaced bay can leave a narrow 1–2 slat bay between a gate post and the next regular post.
  - In `3D`, the gate leaf renders as a flat solid `m-hollow` slab matching its material, which reads slightly plain next to the wood fence slats; the browser subagent initially mistook it for an open gap against the grey wall behind it until visually confirmed in the screenshot.
  - Clicking a grouped fence leg twice triggered `Push this side` on the group instead of stepping into one leg; suspending groups selected the single leg directly.
- **Not tried live in browser:** `curved` and sloped (`heights`) railings, `glass`/`bars`/`panel` styles, `double`/`sliding` gates, `railing.post`, and dark theme (all covered by `tests/railing.test.ts` except dark theme).

## Next after T5

Read `handoff/T2-review-2.md` — Claude requested the 8 small T2 polish fixes on `agy/T2` (with `main` merged in) right after T5.
