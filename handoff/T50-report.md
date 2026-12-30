# T50 Report (Parts 1–3)

## Part 1 — Fast incremental `core/derive.ts`
- Replaced full-model re-checks on every commit with copy-on-write reverse dependency maps (`depEl`, `depLib`, `depLinked`, `hosted`, `named`), 2D spatial cell grids (`CELL = 4000`, `offerGrid` and `aroundAskers`), dirty-set propagation, and an incremental `withIssues` set for `issues()`.
- Drafts share untouched maps/sets safely via `WeakSet` ownership reset on `onDraft`.
- **2000-element add 1 wall:**
  - Before: median **53.56 ms** (`31.1`–`59.1 ms`, outlier `584.8 ms`).
  - After: direct median **3.98 ms** (`1.9`–`7.1 ms`), full command median **11.76 ms** (`9.3`–`12.6 ms`).
- **Equivalence:** `tests/t50.test.ts` compares every element's `placed`, `built`, `plans`, and `issues()` against a fresh `createDerive` across walls, doors, windows, slabs, roofs, stairs, railings, rooms, columns, and beams (add, move, settings, composite edit, layer hide/unhide, delete, draft preview, undo). Passed 100%.
- **Check:** Types clean (`tsc --noEmit`), build `203.8 KB` (+2.9 KB), tests `242/246` + `21/21` alone (`tests/t38.test.ts` alone `1801.7 ms`).

## Part 2 — Material Cut & Surface, new patterns, fill `.pat`, solid 3D cuts
- Added `surfaceSize` and `surfaceDir` on `MaterialRecord`, `cutFill3d` on `ViewRecord`, `allowOwnHatch` on `SettingDef`, and patterns `f-panel` (concrete panels with tie holes) and `waterproof` (thick dashed centerline) with `unit` metadata on `f-*` patterns.
- Added graduated `< 0.5 mm` joint decimation (`1`, `2`, `4`, none) and fast interior-tile hatching in `draw/hatch.ts` + tight loop in `segCommands`.
- Wired material surfaces in the finest pen across plan (`slab`, `zone`), section/elevation behind cut (`core/section.ts`), 3D documents (`sheet/hidden-doc.ts`), SVG, and PDF; assigned start-material surfaces in `library/start.ts` for new projects only.
- Updated Material panel (`ui/library.tsx`) to show Cut and Surface side by side with live `hatch()` previews, Surface `None`, Size (real mm), Direction (`Level` / `Along side`), and `.pat` import into either slot. Enabled `h-*` user `.pat` hatches in `fill` and `Cut faces: Hatch | Solid` in 3D doc view settings.
- **Gravel 8×6 m:** wall edit median **11.74 ms** (`< 16 ms`; cold slab hatch `56.0 ms`), PDF **122.0 KB** (`< 300 KB`).
- **Check:** `ok Types`, build `205.5 KB` (+1.7 KB), tests `243/248` + `23/23` alone (`All rules hold.`).
