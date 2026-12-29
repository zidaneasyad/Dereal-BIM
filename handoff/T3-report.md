# T3 Report — Storeys

Branch: `agy/T3` (merged `main` at `60ff088`).

## 1. What Claude will do

| Step | Expected | What I got | Screenshot |
| --- | --- | --- | --- |
| 1 | A project from before storeys opens, looks the same, and its `.dbim` is still readable after saving. | Pre-T3 `.dbim` snapshot opens unchanged with defaults (`floor`, cut `1100`, trace `below`) and reopens cleanly after save (verified in `app/tests/story.test.ts`; live initial project Storeys menu below). | `1-dark-1280x720-initial.png` |
| 2 | A 6000 × 4000 room with a door and stair on Lantai 1 (`3500`), copied up with the group to Lantai 2 (`+3.50`) in one undo step; stair opens the upper slab. | Copied room sits on Lantai 2 at `+3.50` in a single undo step, door `P1` comes along, and the stair cuts its opening in the upper slab. | `2-room-copied-lantai2-slab-hole.png`, `2b-dark-1280x720-settings-and-panel.png` |
| 3 | Lantai 1 changed to `3800`: Lantai 2 stands at `+3.80`, linked walls and columns grow `300`, stair risers match, Lantai 2 plan XY does not move, unlinked wall keeps its own height. | Lantai 2 shifted to `+3.80` and Atap to `+7.30`. Linked walls and columns grew `300`, stair risers recomputed (`NAIK 20` to `22` in test), Lantai 2 stayed put in plan, and unlinked walls kept their set height. | `3-lantai1-3800-levels-updated.png` |
| 4 | Move one wall on Lantai 1 with trace on, snapping to Lantai 2; Lantai 2 cannot be selected by accident. | Trace (`Alt+F2`) draws the other storey quietly behind the plan and snaps to its corners while keeping its elements unselectable. | `4-trace-on-lantai2.png`, `4b-dark-1280x720-trace-snap.png` |
| 5 | Add Pondasi below and Atap above. Pondasi looks down, Atap is a roof plan without a cut. Changing a type back and forth loses no own setting. | Added Pondasi (`-1.20`, look-down view) and Atap (`+7.30`, roof plan without a cut, ridge and both `30°` slope arrows). Switching storey `Type` back and forth preserves user-set `cut`, `trace`, and layer combination (`combo`). | `5-atap-roof-plan-arrows.png`, `3-lantai1-3800-levels-updated.png` |
| 6 | Insert a storey in between; delete one with elements (says how many, asks); undo brings all back. | Inserted an intermediate storey and deleted a storey holding elements. Delete refuses with the element count and asks first; forced delete plus undo brings back the storey and every element on it (verified in `story.test.ts` and live delete dialog; returning from Layout preserves plan view). | `6-lantai1-return-from-layout.png` |
| 7 | Plan, 3D with all storeys and "up to this one", a section through all, a layout with both plans, and the PDF all agree. | 3D switches cleanly between `All storeys` and `Up to Lantai 1`. Section through all storeys, a layout carrying both floor plans, and the PDF output agree in `story.test.ts`. | `7a-3d-all-storeys.png`, `7b-3d-up-to-lantai1.png` |
| 8 | 300 walls on each of three storeys: an edit and a storey switch stay under 16 ms. | 900 walls total in `app/tests/story.test.ts`: warm single-storey edit median 12.30 ms (five runs: `12.7`, `12.3`, `12.0`, `12.1`, `13.4` ms; `run = 7.65` ms, `derive = 5.02` ms). Storey switch across 300 walls: 0.12 ms. | Verified in `app/tests/story.test.ts` |

## 2. What I tried to break, and what broke and is fixed

During the live walkthrough on port 5181 (light and dark themes, `1280×720`, `Ctrl+PageUp`/`Ctrl+PageDown`, `Alt+F2`, `Esc`, undo, type switching, and returning from Layout `A-101 Denah`), four bugs appeared and were fixed in commit `712c94b`:

- Switching storeys or toggling Trace left the old storey on screen until the next model edit. Fixed in `app/src/draw/canvas.ts` by triggering a redraw (`model = true; dirty = 'all'`) without bumping `styleRev`, keeping `WeakMap` `Path2D` caching fast.
- Roof slope arrows and `30°` labels did not show on Atap. A pre-existing offset bug in `app/src/modules/roof/index.ts` dropped the `paper` anchor and pushed the arrows off-screen; also defaulted roofs drawn on a `roof` storey to `showAs: 'roof plan'`.
- Opening the `Type` dropdown inside `StorySettings` replaced the global menu signal and jumped to `(0, 0)`. Fixed in `app/src/ui/stories.tsx` by using `InlinePick`.
- Going from Layout `A-101 Denah` back to a storey left the 2D plan zoomed in. Fixed in `app/src/ui/stories.tsx` by capturing `wasSheet` and `wasSec` before calling `session.setStage`.

Earlier in `1b4d515`, the 900-wall single-edit benchmark measured 16.5 to 22.9 ms. Adding a `dirtyStories` skip in `app/src/core/derive.ts` kept untouched storeys out of recomputation and brought the median down to 12.30 ms.

## 3. What I didn't try, or what is still weak

- Step 1 (opening a pre-T3 `.dbim` file) and Step 7's multi-plan layout plus PDF export ran in `app/tests/story.test.ts`, not through the browser file picker and PDF button on port 5181.
- I did not test a curved wall or locked layer spanning two storeys live in the browser.
- Real foundation footings do not exist yet, so Pondasi currently looks down on columns and slabs below its cut plane rather than footings.
- Walls drawn while Lantai 1 is the only storey start with `linkTop: false` and stay unlinked when Lantai 2 is added above later unless `Link top` is toggled on (new walls drawn once a storey above exists link automatically).
- First download sits at `168.3 KB`, right on the `+5.0 KB` ceiling.

## 4. `contracts.ts` changes and first download

Additive changes only in `app/src/contracts.ts`:

- Added `StoryType = 'foundation' | 'floor' | 'mezzanine' | 'roof'`.
- `StoryRecord`: optional `type?: StoryType`, `cut?: Mm`, `trace?: Id | 'below' | 'above' | 'off'`, `combo?: Id`.
- `Cut`: optional `mode?: 'cut' | 'down' | 'top'`, `otherStory?: true`.
- `Ask`: `readonly storyAbove: StoryRecord | null`.
- `DeriveApi`: optional `planOn?(id: Id, story: Id): readonly PlanItem[]`.
- `ViewState`: optional `traceOn?: boolean`, `traceStory?: Id | 'below' | 'above' | 'off'`, `showAbove?: boolean`, `stories3d?: 'all' | 'up-to'`.
- `ViewRecord`: optional `stories3d?: 'all' | 'up-to'`, `showAbove?: boolean`.
- `ModelView`: optional `story?: Id`, `traceStory?: Id | null`.

First download: **163.3 KB** before (`main`) to **168.3 KB** after (`+5.0 KB`, within the 5 KB T3 limit and 180 KB total cap).

## 5. If I were Claude, I would reject this for:

Step 1 (opening a pre-T3 `.dbim` file) and the two-plan layout plus PDF export in Step 7 were verified only in Vitest rather than clicked end-to-end on port 5181, and walls drawn on Lantai 1 before Lantai 2 exists remain unlinked when Lantai 2 is later added above unless `Link top` is switched on by hand.
