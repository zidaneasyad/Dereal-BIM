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

## Small things first in package 3, one commit "P2: ..."
1. **Hairlines between the layers of a roof** in a section on a layout at 1:100, where all layers are one solid colour. One closed area, as walls have.
2. **An isometric as a flat drawing also from the navigator:** "Open as drawing" on the right mouse button of the saved view. Today only a double click on the layout does it (`openSection(id)` in `ui/state.tsx` takes a view too).
3. **A perspective can't be written on.** Say so in one line when a drawing tool is chosen there, with "Open as drawing" when the view is an isometric.
4. Moving a wall with 20 labelled rooms takes 14 to 20 ms, right at the limit. Only the labels of rooms that changed need new work.
