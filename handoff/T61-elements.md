# After T60: every element says what it means (list of the user, 31 December)

## The vision, the test for every tool
Architects lose their time on workarounds: software makes them draw what they mean with something else. Here every tool takes the intention directly: **"this, here, connected to that and that."**
- A thing is made with its own tool, never faked with another one.
- A connection is a fact in the model (post on stair, door in curtain wall, beam on column), not two things that happen to touch. When one moves, the other follows.
- Every part you can see can be picked, with its own reference, and changed there.
- If a user needs a workaround, that is a fault. Write it in the report.

This is a list to cut tasks from, not one task. Claude or the user picks; each block becomes its own task file with its own acceptance. T60 comes first: nearly all of this uses its boxes, nodes and references. Where an older plan has the same tool (`PLAN.md`, `design/future-tools.md`), merge them; the newer wish wins.

## A. Small, for all elements
1. **`Ctrl+R`** turns the selection, or what is being placed, 90 degrees around its reference point. `Ctrl+Shift+R` the other way. Stop the browser from reloading.
2. **`G` while placing** switches the geometry method (straight, curved, chain, rectangle...) and keeps every point already clicked. Never from zero. Check that `G` is free, otherwise say so.
3. **Ghost preview:** what is placed is shown as the real element, see-through, with its hatch and lines, in plan, section and 3D, joined to its neighbours as it will be. Same result as the click.
4. **Snap of placed objects:** today only one side of a wall takes them, and no corner. Both sides, corners (turned to fit both walls), slab edges, columns. Each object says which of its references goes to the wall: back of a wardrobe, centre of a table.
5. **Hatch follows the element:** along the wall, turning with it, continuous around a chamfered or mitred corner, and bending along a curved wall. Never broken at the corner. Plan, section and layout alike.

## B. Beams and slanted columns
6. Beams join in their nodes and in a chain as walls do: mitre, T, crossing, priority. Test with a chain, a closed ring and a beam on a column.
7. A beam curves sideways, upwards, or both together. The direction of its top and bottom face can be set at the ends and edges as at a roof edge: square, level, plumb. Icons, not text.

**Slanted column** (belongs to this block; where an older task has it too, do it once):
- Its reference is a line with a foot and a head. Pull either one, in plan, section or 3D; typing the angle and direction works too. `Shift` while pulling the head makes it upright again.
- Foot and head snap to beams, slabs, roofs, walls and nodes, and stay attached: when the beam moves, the head follows. A link button per end frees it.
- Its ends are cut level, square to the column, or along what they meet. Icons, not text.
- Plan: cut at the cut height, foot and head as thin and dashed outlines with the line between them. The section shows its true slope.
- It joins with beams, another column in one node (V and tree shapes), a foundation pad and the finish around it. The schedule gives its true length.

## C. Library picker, one for all
8. One window with pictures for objects, plants, doors, windows: each shows its real plan and 3D view, drawn from its own numbers, not a stored image. Search, groups, recent, favourites. Replaces the text lists. Pictures are made when seen, and kept.
9. Doors and windows: parts are chosen by picture in the same window: frame, leaf, handle, threshold, glazing bars, sill. A **corner window** that sits in two walls and follows both.
10. Objects get proper 2D symbols for each scale and a 3D body, both from one description.

## D. Things made of parts
11. **Railing:** posts, rails, infill and handrail are parts with references of their own, and really join, as column and beam do. A window to make and edit a scheme, with live preview. Magic wand on a stair, slab edge or wall top makes the railing and keeps it attached.
12. **Curtain wall:** a scheme that can be a grid, free lines, or follow a rule (sizes from length, height, a wave). Each frame and panel can be picked and changed. It **acts as a wall**: doors and windows go straight in, with their own special frame, and take the place of panels. It joins walls, closes rooms, and can carry a railing. The scheme window is the one from railing.
13. **Shell:** for curved and irregular forms: extruded, revolved, ruled between two lines. Thickness, layers, openings, and it can trim others as a roof does.

## E. Going up
14. **Stair:** drawn step by step like a wall chain, along its reference line. Straight, L and U are never chosen, they follow from the line. Riser and going stay between their smallest and largest over the whole line; what is left to climb is shown while drawing. Landings by a click, winders where the line turns. Later round.
    The icons choose only **how it is carried**: monolithic, side stringers, centre spine, cantilever. Each has its own settings, shown in a picture.
15. **Ramp or slope:** same drawing and same base as the stair, with a slope in percent. Snaps to any level: storey, slab, landing, or one typed. Type two of slope, length and height; the third follows. Warn above the chosen limit.

## F. Ground
16. **Plinth and foundation:** pad under a column, strip under a wall, beam between pads, plinth on top. Click the column or wall and it is there, attached, and follows. Use the tool plan that already exists.

## G. Quick hands
17. **Hold `Space` = magic wand.** With a drawing tool running, hold it and point at a wall, slab, room or closed outline: the ghost shows what would be made around it, a click makes it, letting go returns to the tool with its points kept. Check what `Space` does today and say so if they clash.
18. **Hold `Ctrl` = trim**, as in Archicad. With nothing being moved or placed: the piece under the pointer, between its two nearest crossings, lights up; a click removes it. While something is being moved, `Ctrl` stays copy. The pointer icon shows which one it is.

## H. Magic button: documentation that suggests itself
19. One quiet button in plan, section and elevation. It looks at the open view and lists what is missing; nothing is added before the user says so.
    - **How:** fixed rules, no AI and nothing online. A rule reads the model, finds a gap and offers existing commands to fill it.
    - **Plan:** outer dimension chains (openings, axes, total), room names and areas, door and window marks, levels, section marks, north, stair arrow.
    - **Section and elevation:** storey levels, heights of floor, sill, head and ridge, axes, build-up notes of cut walls, slabs and roofs, room names.
    - Pointing at a line of the list shows its ghost in the drawing. Tick what you want, or take all: one undo step. What is dismissed doesn't come back in that view.
    - Dimensions stay attached to the model and move with it. Text never lies over text or over a cut line.
    - Start with two rules, outer dimensions in plan and storey levels in section, and show them. Each later rule is a few lines in a list.
    - Later the AI link can call the same rules and pick from them.

## Order
T60, then A, B, C (8, 9), D (11, 12), E, C (10), F, D (13). G goes with A. H comes after D, or earlier when sheets are needed. A and B can be one package. Railing before curtain wall, stair before ramp: they share their parts.

## For every block
Boxes and references as in T60. No new packages. Heavy windows load when opened. Under 16 ms per step. Try it in the app and write down what you saw.
