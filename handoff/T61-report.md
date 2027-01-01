# T60 and T61: report, block by block

## T60: box and surface nodes, blue moves, three axes

- Works: corners and edges of the body are blue and take all of it (Move first, then Rotate); its own line is orange and changes it. Something irregular has a dashed box with 8 corners. A corner can be put on any other corner, in plan, section and 3D. `Tab` or `F` takes the other one where both lie on each other, and a small label says which is held.
- Works: moving along X, Y and up and down. Arrow right, left and up lock an axis, the same key frees it, a typed number follows it. In 3D the pointer also finds "up" by itself. Seen in the app with a slab and a turned outline, a column onto a slab corner, 900 up, and a slab in a section.
- Fault of the slab: its nodes stood at the bottom and the top at once; now only at the reference level. Fault of the column: it could only be taken by its centre; now by 8 corners, its foot and its top. The preview in a section showed only what is seen behind; now also what is cut.
- Changed on purpose: the faces of a wall no longer pull it sideways, its own line does. Heights come from the own line in a section. A plant's width is a button on its centre, no longer a corner.
- Missing: a railing has no height of its own and says so when moved up. The edges of a dashed box can be taken but nothing snaps along them. In something with more than 48 corners only the box shows.
- Not tried: more than 50 selected, curved walls in 3D, doors and windows in 3D by their blue corners.

## T61 A and G: quick hands, snapping, hatch

- Works: `Ctrl+R` and `Ctrl+Shift+R` turn the selection by 90 degrees, and an object, plant, column or text that is being placed. `G` goes to the next way of drawing and keeps the clicked points. Objects catch both sides of a wall, its corners, slab edges and columns. What is being placed is see-through until the click.
- Works, seen in the app: hold `Space` with the wall tool, point at a slab, and one click makes the walls all around it. The hatch of a wall turns with it, goes on around a chamfer and bends with a curve (also in layouts, which use the same hatch).
- Limits of the hatch: with soft insulation two walls only meet when both were drawn in the same direction, as in a chain. Lines in one direction can't close around every shape: at a slanted corner they meet on the reference line and bend there. The level cut in 3D still uses the old hatch.
- Clashes: `G` was and is the grid tool when nothing is being drawn. While drawing it belongs to the way of drawing. `Space` tapped still flips, only held it is the wand.
- `Ctrl` held cuts off a piece between two crossings, in plan only, for walls, beams and lines; not for slab outlines, and not where a door or window sits. Tested, but not looked at in the app. Nor were `Ctrl+R` and the corner snap.
- A table is caught by its centre, as the list says, so half of it lies over the wall. Please say if that is meant.

## T61 B: beams and the slanted column

- Beams join as walls do: mitre, T, and the deeper one runs through the shallower one. They use the same joint solver, kept apart from the walls. An end can be left apart. Seen in the app: a mitre in plan and 3D. In tests: T, deeper beam, steel I through a corner.
- A beam can bow upwards (setting, or pull its middle up in 3D), curve sideways, or both. Its ends are cut upright, square or level, with icons.
- Slanted column: a third way to place a column, or `Lean` on the middle of one that stands. Seen in the app: pulling the head with distance and angle, plan with cut, foot, head and line, 3D, and after a reload. The head goes along with the beam it holds on to; "Let go" frees it. Ends level, square or along what they meet. The schedule has the true length. `Lean` and `Towards` can be typed.
- Changed on purpose: two equal beams in a corner now make a mitre (one ran through before), and a deeper beam goes on to the far side of the shallower one.
- Missing: `Shift` for upright again (there is an `Upright` button on the head), joints for a beam of several segments in one element (it is still only trimmed), foundation pads (they don't exist yet). A beam around a column that leans is trimmed by the outline of its head. Not looked at: the slanted column in a section, and pulling the bow in 3D.

## T61 C 8 and 9: library with pictures, door and window parts, corner window

- One window for objects, plants, doors, windows and corner windows: every item with its real plan and 3D view, drawn by the element itself when you scroll to it. Search, groups, recent, favourites. Seen in the app: objects, corner window, doors.
- New parts: leaf fill (solid, glass, cross, grid) and handle for doors, glazing bars and handle for windows. Everything new starts as "none", and the small front picture in the panel shows fills and bars.
- Corner window: one element in two walls, with a width along each, a post or glass to glass. Seen: placed with one click, plan and 3D. In tests: follows both walls, other angles, save and open, deleting a wall takes it along with a sentence, undo brings both back.
- Changed for older files: a door with a threshold now also has it in 3D and sections (5 mm). Before it was only in plan.
- Missing: corner window only in straight walls of one segment, fixed glass only, not in the window schedule yet; "Move" on the window alone refuses (drag its middle to another corner instead). Plant pictures take about 100 ms each.
- Not tried in the app: light theme, 1280 x 720, a corner window in a section, several doors at once in the window.
