# T8 Report — Navigator, Properties Left, Home Page

## What Claude will do — verified in real Chromium (`http://localhost:3000`)

| Step | What was tested | Result | Screenshot |
|---|---|---|---|
| 1. Empty start, Home, room thumbnail | Fresh browser opens Home immediately with `New project` and `Open file` (no tips/logos/samples). Clicked `New project` → empty drawing ready, Navigator open, Properties absent. Drew 4-wall room, reloaded → stayed on open project. Clicked project name in top-left → Home card appeared with crisp SVG plan of the room; 1 click reopened it. | Pass | `handoff/shots/T8/1-home.png`, `7-home-dark.png` |
| 2. Navigator (6 groups, 1-click, `PageDown`) | Created 2 storeys, 2 sections (`Potongan A-A`, `Potongan B-B`), 1 elevation (`Tampak 1`), 2 saved views (`Denah L1`, `Denah L2`), 1 layout (`A-101 Denah Utama`), 1 publisher set (`All layouts`). Reached every item in 1 click with `aria-current="true"` lit; walked through all 9 items with `PageDown`; verified double-click rename, reorder, and fold persistence across reload. | Pass | `handoff/shots/T8/2-navigator.png` |
| 3. Stable drawing & independent fold strips | Selected wall, deselected, placed/selected door, started Wall tool: stage canvas rect moved 0 px; moving mouse across canvas caused 0 DOM mutations in `#panel` and `#nav`. Folded Properties (left) and Navigator (right) independently to thin edge strips, reloaded → both stayed folded; unfolded both cleanly. Swapped `Panel side` to Right → both sides swapped cleanly. | Pass | `handoff/shots/T8/3-folded.png` |
| 4. Inline settings in Navigator | Changed `Lantai 1` height to `3600` (auto-shifted `Lantai 2` to `+3.60`), changed `Denah L1` scale to `1:100`, changed `A-101 Denah Utama` paper to `A2`, and changed `All layouts` file name to `{project} DED` — all inline below each item with zero extra windows. | Pass | `handoff/shots/T8/4-inline-settings.png` |
| 5. 1280 × 720, light & dark, both sides open | Verified at `1280 × 720` with Properties (left) and Navigator (right) open in light and dark themes. All 16 top-dock buttons (including separate Column, Beam, Slab, Roof, Stair, Railing) directly reachable with 0 overflow into `More` and 0 bounding-box overlaps between `#tl`, `#top`, `#panel`, `#nav`, `#bot`, `#gear`. | Pass | `handoff/shots/T8/5-1280-light.png`, `6-1280-dark.png` |
| 6. Visual cleanup pass | Inspected screenshots: fixed `.saved.open` inputs blending into `--field` background (gave inline fields `--surface` contrast), hid rest-state hover actions so active blue highlight spans full width, and ensured only one inline settings drawer stays open at a time. | Pass | All shots above |

## What we tried to break (and fixed)

- **Returning from Home then opening a layout:** First pass unmounted `<Stage />` while on Home; remounting it left stale `effect()` subscriptions and broke `createSheetCanvas`'s `ResizeObserver`. Fixed by mounting the workspace once on first project open and overlaying `<Home />` cleanly (`z-index: 20`) when returning to Home — 0 console errors across all flows.
- **Navigator `+` on Sections & Elevations:** First pass looked up `allItems().find(i => i.id === 'section.draw')` instead of `itemOf('section.draw')`, so `+` did nothing. Fixed with `itemOf(id)`; both now start the draw tools cleanly.
- **Fast typing into `NameLine`:** `useEffect` focus could drop the first letters into global shortcuts (`D`, `N`). Switched to `useLayoutEffect` for synchronous focus.
- **View Map removal:** Removed old `ViewMap` (`opt-map`) from the bottom dock and deleted `app/src/ui/stories.tsx` (moved into `navigator.tsx` + lazy `nav-settings.tsx`).

## What wasn't tried / still weak

- **Google Drive live merge on Home:** Tested browser storage and card ordering/thumbnails live, and wired Drive-connect re-fetch (`driveName` watch) plus automatic copy-to-browser when opening a Drive-only card, but could not pick a live local Drive folder in headless Chromium.
- **PDF export from inline Publisher set:** Verified inline editing of publisher set name, layouts, file mode, file name, and colour, but did not trigger an actual PDF download in Chromium.
- **Git / `T33.md` environment note:** This AI Studio workspace has no `.git` directory, so `npm run check T8` (git diff check) and `git push` could not run from shell; `handoff/T33.md` is not yet present in `/handoff/`. All static rules, types, build/size, and tests were run directly.

## Size, contracts, and checks

- **`contracts.ts` changes:** None (0 changes).
- **First download (`node app/scripts/size.mjs`):** `171.6 KB` before T8 → **`173.8 KB`** of `180 KB` (**`+2.2 KB`**, within T8's `+3.0 KB` ceiling). Inline item settings (`nav-settings.tsx`, `2.5 KB` later) and SVG thumbnail generation (`thumbs.ts` + `draw/svg.ts`, `1.9 KB` later) are lazy-loaded.
- **Types (`tsc --noEmit`):** 0 errors.
- **Tests (`vitest`):** 149/150 pass in full 24-worker parallel run (`tests/story.test.ts` 900-wall edit hit 16.63 ms under 24-worker CPU contention); `tests/story.test.ts` passes 9/9 standalone at **9.93 ms** median edit (0.07 ms story switch). Added `app/tests/home.test.ts` (2/2 pass).

## If I were Claude, I would reject this for:

- **Top-left corner has a second tiny button (`⌄`) beside the project name:** Clicking the project name returns directly to Home in one click as required, while `Rename` / `Drive` / `Download copy` / `Composites` moved to an adjacent chevron button. That adds one extra icon to `#tl`, though it preserves every project-menu action without cluttering the Home flow.
- **Saved-view `combo` edit applies that combination live:** Because `core/command/list.ts` (`comboFor`) is outside T8's allowed files and validates a view's combo against the current screen layers, changing a saved view's layer combination inline in `nav-settings.tsx` applies that combination in the same undo step so `view.update` persists it cleanly.
