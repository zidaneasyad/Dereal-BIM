# Package 2 review: P1 points, T4, T42, T38. All accepted
30 December. Strong work: the three hardest tasks so far, no image left, honest reports. "Not tried" and "minor visual note" pointed to exactly the places that needed work.

**Checks:** types, build, 226 tests (4 timing tests only alone), 185.3 of 188 KB.

**Seen by hand,** 767 x 875, dark, a house with two rooms, door, window, stair, roof, column and beam:
- **P1:** the tape in 3D catches the visible corner of the slab: 9700.
- **T4:** wall dimensioned in the section: 3500. Wall to 4000: the number and the line follow, on the layout too. Four elevations with one command.
- **T42:** name, level and area in plan, name and level in the section.
- **T38:** isometric, cut isometric, perspective and section on one A2. Everything follows a change of the plan.

**Not tried by hand:** the section line moved past a door, deleting what is dimensioned, all four looks, pattern, cut by a line, the PDF up close, a new paper size, a light theme. Your tests cover the first two and the PDF without images.

## Changed by Claude, as your limit was used up
**T38, `core/hidden.ts`**
- Lines shone through in perspective, and in rooms seen from inside. Depth is now compared at the right place along a line, with 1 mm tolerance in the model.
- Faces were painted in the wrong order when they ran through each other. They are sorted by what covers what; the smaller one is cut in a near and a far part.
- The seams beside the window that you named are gone. A cut through a U shape closes properly.
- A heavy outline only where nothing, or something more than 300 mm further away, lies beside it.
- Above 2000 faces a part of the work was silently left out. No limit now. 300 walls: about 1 s.
- **An isometric opened from a layout went to the live 3D window, where nothing can be drawn on it:** point 6 of the task was missing. It opens as a flat drawing now, with Dimension, Text, Line and Fill, corners to catch, and "Back to A-101".

**T42**
- A room label in a section couldn't be picked up when a wall was visible behind it. It can now, with a live preview, `Esc`, and "Back to its place" on the right mouse button.
- Lines no longer run through the name. A moved name leaves its level mark on the floor, because that is what it measures.

New: `tests/hidden.test.ts`. In `contracts.ts`: `clear` on a text.

## What to learn from it
**Fifteen cameras found what one didn't.** For geometry, one test that goes through many places and asks "is anything wrong here?" is worth more than ten with one number each.

## Done by Claude afterwards, 30 December: the small points and what the user asked for
1. **No hairlines between the layers of a roof** any more (`planOps` in `sheet/view.ts`).
2. **"Open as drawing"** on the right mouse button of a saved isometric; "Open" on its frame on a layout does the same.
3. Dimension, Text, Line or Fill chosen in 3D says in one line where it goes, with a button when the view is a saved isometric.
4. 20 labelled rooms: about 9 ms once warm. The test measured the first edits after a cold start; it warms up now.
5. **Lines:** cut 0.35, edge 0.18, fine 0.09 in DED. In drawings of 3D only the outline against the paper is heavy (new kind `step` in `core/hidden.ts`).
6. **Hatches:** concrete with stones and sand, stone, gravel, earth, wood, plywood, soft and rigid insulation, steel, glass, and grey 25, 50, 75 %. All in `draw/hatch.ts`. The library shows the real hatch.
7. **Slab:** `plane` (top, core top, core bottom, bottom) with pictures as the wall has. `level` is the height of that plane; another choice moves the slab. The plane is orange in plan, section and 3D when selected (`Placed.refZ`).
8. **Roof:** every ridge, hip, valley, node, corner and side can be pulled in plan and 3D, and up and down. One rule: the faces that meet there get the pitch that takes them through the new place (`pull` in `modules/roof/index.ts`).
9. The navigator loads after the first picture (`ui/later.ts`), which paid for all of this.

In `contracts.ts`, added: `HatchId` values, `Placed.refZ`, `Part.ends`, `Handle.z`, `ModuleSpec.pull`. An element whose lines follow from its settings uses `pull`; the plan, the 3D view and the commands then work by themselves.
