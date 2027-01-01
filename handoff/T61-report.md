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

## T61 D 11 and 12: railing, curtain wall, parts window

- Works, seen in the app: a curtain wall as a chain with a corner; a door takes the place of a panel and gets frames around it; in the parts window one panel made solid and a slanted line drawn with two clicks, both right in 3D. Magic wand (Space held) on a floor puts a railing on all its edges in one click; it says "Stands on SL-001" with a button to let go. In the section the railing stands on the floor.
- Works, in the tests only: two railings that meet share a post and a mitred rail; a railing follows the floor and lets go when it's moved by hand; a curtain wall joins a wall and closes a room; taking out, bringing back and moving a bar; shifted rows, diagonals, waves and free lines leave no gaps.
- Not tried in the app: railing on a wall top, separate handrail, windows in a curtain wall, curved curtain wall, a railing on a curtain wall, a curtain wall cut by a section.
- Missing: a railing on a stair (comes with the stair), panels of your own shape, corner panels of bent glass. Drawing a free line snaps to panel corners and middles, otherwise to steps of 50 mm.
- Check: types, build (281.5 KB) and rules hold. One speed test fails: 40 columns and 40 beams on one axis took 16.9 ms, limit 16. Side by side on this PC the commit before this block takes 18 to 19 ms and this one 17 to 18 ms, so this block didn't cause it, but the limit isn't met today.
- First download grew by 11 KB in this block and is well over the 180 KB in AGENTS.md. Loading elements only when they're used would be the way down.

## T61 E 14 and 15: stair and slope

- Works, seen in the app: a stair drawn click by click; at the pointer stands "20 × 175 / 280 · 525 left to climb", and when riser and going fit inside their limits "arrives at 3500", where the click ends it. A click on a straight line makes a landing. A corner changes between landing and winders with a button at its node. The icons choose only how it's carried (monolithic, side stringers, centre spine, cantilever); the Parts window shows it from the side and cut across, with its sizes.
- Works, seen in the app: a slope of 8 % to 500 high ends at the right length by itself. The wand puts a railing on the side of a stair, over its landing, and on a slope.
- Works, in the tests only: a stair or slope arrives at a floor of another height in the same storey, follows it when it moves, and lets go when the height is typed; two of slope, length and height give the third; a warning above the largest slope; all four ways of being carried for steps and slope, with landings and winders.
- Not tried in the app: side stringers and cantilever in 3D, a slope with turns, arriving at a landing of another stair, old files with steel or wood stairs (tested on the settings only).
- Changed: the separate straight, L, U and four-point tools are gone. Older stairs keep their own way of dividing steps.
- Missing: round stairs (later round); a spine under winders is level, not stepped; Round and Chamfer still show at a stair's corner but do nothing useful; the slope that follows from length and height is written in the plan, not in the panel.
- Check: types, build (286 KB) and rules hold. One speed test missed in the check (17.2 ms, limit 16), then passed 3 of 3 alone; the version before these two blocks also missed it once in 3.

## T61 H 19: magic button, first two rules

- Works, seen in the app: a button in the view bar lists what the open drawing misses. Pointing at a line shows its ghost, a switch takes it in or out, the cross stops it for that drawing, "Add all" is one undo step.
- Plan: chains around the building with walls and openings, axes, and the total; a slanted wall gets its own. What one side says isn't repeated on the other. A door added later joins the chain that is there (tested, not seen in the app). Section: storey to storey, attached to the storeys.
- Not tried in the app: axes, the cross, an elevation.
- Missing: every other rule in the list (room names, marks, levels, north, heights of openings, build-up notes). A chain may cross something else that stands outside the building, such as a stair: it only looks at walls. Axes that belong to another storey are measured but don't stay attached. What is dismissed is kept in this browser, not in the file.
- Check: types, build (286.2 KB) and rules hold. Two speed tests miss 16 ms, one of them by much (23 to 29 ms, PC busy). Side by side the version before these blocks is as slow (27 to 30 against 25 to 29).

## T61 C 10: objects with a symbol per scale and a real body

- Works, seen in the app: 30 objects instead of 16, each from one description that gives the plan symbol, its details at 1:50 and larger, and the 3D body. New: nightstand, corner sofa, TV unit, bookshelf, round and meeting table, wall cabinet, washing machine, squat toilet, bathtub, car, motorbike. Cupboards, sofas and tables add doors, seats and chairs when they get wider. Basins, baths and toilets are hollow. Each part has its own material.
- Tested only: details left out at 1:100, a wall cabinet dashed in plan, a narrowed or widened object stays inside its size.
- Changed: a selected object is caught by its outline box, not by every leg and cushion. Older files show the new drawings at the same sizes.
- Missing: own objects made by the user, a look for each cushion or front, objects from a file. Cushions and mattresses use the white paint material, since the library has no fabric. 3D was seen from far only.
- Check: types, build (288.7 KB) and rules hold. One test failed because of the new corners and is fixed. The two speed tests still miss, as before.

## T17 / T61 F: foundation, pad and strip

- Works, seen in the app: **pad** under a column (next to the column tool) with pedestal, sloping top, lean concrete, sand and piles; **strip** under walls: one click on a wall takes every wall that runs on from it, in river stone, with sloof, base layer and sand. In plan dashed under the floor, in section with its own hatch per layer, in 3D with the ground off.
- Works, in the tests only: 20 columns, one step, 20 pads; 0.363 m3; a pad 200 aside stays 200 aside and its pedestal stays under the column; piles keep their distance to the edge; strip corners counted once; a split wall stays carried; a wall or column taken away leaves its foundation.
- A strip moved by hand lets go of its walls and says nothing about it. A pad may stand aside; a strip has the setting "Aside" for that.
- Not tried in the app: a foundation storey (there the lines are solid and the sloof is cut), the concrete strip, round columns, pulling the plate by its corners ("Size" on the middle point), curved walls.
- Missing: raft (draw a slab for now, without piles), marks P1/P2 per equal size (each has its own number), a tie beam from pad to pad (use the beam), pile pattern as a picture (it follows from the number). Depth is measured from 0.00, not from the ground. Where an inner wall meets an outer one the two strips overlap, and that spot is counted twice.
- Correction: the older copy of the app that once opened after a build was not the browser's memory. The preview server shows another copy while a build is being written. Nothing to fix in the app.
- Check: types, build (295 KB) and rules hold. One speed test still misses (40 columns and 40 beams, 24 ms, limit 16), as before these blocks.

## T61 D 13: shell

- **Works:** three tools behind the roof button: vault (a profile along a line), dome (a profile turned round a centre, whole or part) and ruled (between two lines). Composite, thickness, rise, width, round, pointed or parabola. Openings in the curved face. Seen in the app: live preview of all three, plan, Iso, a section through the dome, selecting by the edge in plan and by clicking in 3D, and pulling a corner of an opening.
- **Tested, not seen in the app:** closed bodies with the right volume, and walls ending against a vault ("Trim the walls below" in the right-click menu). Only walls on the same storey are trimmed; columns and other elements aren't.
- **Not tried:** pulling the heights of a ruled shell in 3D, and the other handles of the three forms.
- **Limits:** the inside face is the drawn surface and the thickness grows outward. A round rise above half the width becomes half an ellipse. An opening can't cross the line where the dome starts. Domes are made of flat pieces. There is no free-drawn profile to extrude or revolve.
- **Changed in the core:** in `core/tool/grip.ts` an element with a line and a body can also be taken by its drawn outline.
- **Check:** types, rules and build pass, first download 300.0 KB. In the full run 6 of 339 tests failed in the crowded first pass; run again alone, one still fails: `t11-axes`, 40 columns and 40 beams, limit 16 ms. Run by itself the latest version takes about 17 to 19 ms and missed every time. The version before these blocks (`731ceb1`) missed 4 of 10 runs, at 16.6 to 19.4 ms. So these blocks probably made it a little slower, and I didn't find one cause. The full check ran on the final code.

## Stopped here on 1 January 2027, at the user's wish

- **State:** all T61 blocks including the shell are pushed. No unfinished code anywhere. Order for the next time: back to the wall, [T62](T62.md), [T63](T63.md).
- **Next step, back to the wall** (only read so far, nothing changed). The user decided about the table that catches by its centre: "Back to the wall".
  - Near a wall side the back edge lies flush on it, on whichever side the pointer is, and the object faces away from the wall. In a corner, back and side both lie flush. Claude's reading: the same for slab edges; on a column centre the centre stays.
  - Anything turned by hand (`Ctrl+R`) keeps its turn: then the edge nearest to the wall lies flush.
  - Preview equals result, one undo step, in plan, and in 3D if the same snap is used there.
  - Where: `against()` in `modules/object/index.ts` already lays backs and corners flush. Tables, car and motorbike skip it through `snap: 'centre'` in `blocks.ts`. Still to find out: what moving an existing object does, and how `turn` from `Ctrl+R` goes with the wall.
  - Then: one short test, one look in the app, the line about the table under A and G above, and point 4 in `T61-elements.md`, which says "centre of a table".
