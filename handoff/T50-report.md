# T50 Report (Parts 1–3)

## Part 1 — Fast incremental `core/derive.ts`
- Replaced full-model re-checks on every commit with copy-on-write reverse dependency maps (`depEl`, `depLib`, `depLinked`, `hosted`, `named`), 2D spatial cell grids (`CELL = 4000`, `offerGrid` and `aroundAskers`), dirty-set propagation, and an incremental `withIssues` set for `issues()`.
- Drafts share untouched maps/sets safely via `WeakSet` ownership reset on `onDraft`.
- **2000-element add 1 wall:**
  - Before: median **53.56 ms** (`31.1`–`59.1 ms`, outlier `584.8 ms`).
  - After: direct median **3.98 ms** (`1.9`–`7.1 ms`), full command median **11.76 ms** (`9.3`–`12.6 ms`).
- **Equivalence:** `tests/t50.test.ts` compares every element's `placed`, `built`, `plans`, and `issues()` against a fresh `createDerive` across walls, doors, windows, slabs, roofs, stairs, railings, rooms, columns, and beams (add, move, settings, composite edit, layer hide/unhide, delete, draft preview, undo). Passed 100%.
- **Check:** Types clean (`tsc --noEmit`), build `203.8 KB` (+2.9 KB), tests `242/246` + `21/21` alone (`tests/t38.test.ts` alone `1801.7 ms`).
