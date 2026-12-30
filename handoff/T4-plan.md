# T4 plan — Sections: dimensions that follow, four elevations at once

## What is stored
- Section dimension links use the existing `links: { "to.i": { el, part } }` field (`whenGone: "let-go"`).
- Per-point section metadata lives in `set.on[i]`:
  - Cut edge: `{ s: "cut", z: "low" | "high", dx?, dz? }` (optional offset when clicking along a horizontal/vertical span).
  - Seen edge: `{ s: "seen", end?: "a" | "b" | null, z: "low" | "high", dx?, dz? }`.
  - Storey level or datum: `{ s: "story", id }` or `{ s: "zero" }`.
  - Unlinked old dimensions keep `"a" | "b" | number | null` unchanged.
- Section text and line gain optional `followStory` (storey id, default `null` = off) and quiet `followBase` (storey level when attached).
- Four elevations at once (`elevation.four`) creates four ordinary elevation records (`marker: "elevation"`), named `Depan`, `Samping Kanan`, `Belakang`, `Samping Kiri` (or numbered suffix when taken), offset 3000 mm outside the building box.

## What is calculated
- Dimension points in a section are projected directly from the linked element's part geometry, `volume` heights (including sloped planes), and the section's `looks` line. `pictureOf` is never called.
- Story-linked text and line shift vertically by `story.level - followBase`.
- Storey levels and ±0.00 are exposed as snap points/lines in section `Picture.points` / `Picture.lines`.

## Who asks whom
- `dimension` asks `el.story` for `looks`, each linked element for `part` (with `z`) and `volume`, and `ask.storyOf(id)` for storey-level points.
- `text` and `line` ask `ask.storyOf(followStory)` when enabled.
- `core/derive.ts` caches `storyOf` with library questions so sections off-screen are never recomputed when a plan wall moves.

## What follows when something changes
- Changing a storey height or opening height updates linked section dimensions in plan, section, layout, and PDF without touching the section.
- Moving a section line re-projects linked points. If a cut or seen edge leaves the section line/depth/crop, the dimension keeps its last coordinates, draws dashed (`pen: "above"`), and emits a `reference-lost` warning issue.
- Deleting a linked element lets go of the link as in plan; deleting a section still deletes annotations inside it.
- Changing `followStory` bakes the previous shift into the element's coordinates and resets `followBase`.

## What the user can do
- Click cut edges, seen edges, storey levels, or ±0.00 to place linked dimensions in a section or elevation.
- Click "Four elevations" beside Elevation to place all four views in one undo step (refuses with one sentence when nothing is drawn yet).
- Toggle `Follows storey` on text or lines inside a section.
