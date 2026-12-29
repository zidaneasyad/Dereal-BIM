# How to build the complicated ones

For T4, T7, T11, T12, T14 and T17 to T32. Read this once, then the task. The task file says **what**; this says **how**, where it usually goes wrong, and with which numbers Claude will check.

## The way to work
1. **Half a page first,** in `handoff/<task>-plan.md`: what is stored, what is calculated, who asks whom through which ability, what follows when a neighbour changes, what the user can grab. Push it with the first step. No need to wait.
2. **Geometry before screen.** The calculation as plain functions with tests on the numbers below. Then the element in plan. Then modifying. Then section and elevation. Then 3D. Then schedule and right click. Each a working commit.
3. **Store the wish, calculate the result.** Store "rise 3200, comfortable"; not 18 finished steps. Never store what follows from a neighbour.
4. **One source for all views.** Plan, section, elevation, 3D and quantity come from the same body. A number in the schedule that isn't measured from it is wrong sooner or later.
5. **Each element has its sums that must be right** (below). Test those, not pictures.
6. **Bad cases are part of the work:** zero length, too short, turned round, mirrored, on another storey, neighbour deleted, very large. Never crash, never vanish: draw what is possible and say one sentence.
7. **Measure** with 300 walls on three storeys: one edit and one preview step under 16 ms. Calculate only what changed.
8. **A new tool feels like the old ones:** panel left with pictures, two clicks, `Esc`, palette, right click, undo, copy to storey, favorites. Part C of `T33.md`.

**Too big for one push?** Split it as 26a, 26b. Each part is finished and useful alone. Never half a tool in the dock.

## Already in the queue

**T4 Sections.** A dimension in a section holds on to the element and which edge of it, not to a place on the paper. Same `PartRef` as in plan, with height. An edge that is gone: the dimension stays, dashed, and says so. *Check:* storeys 0 and +3.50 with a 120 slab: 3380 clear. Raise the storey by 200: 3580, and the text follows. A section line that is moved never loses a dimension whose element is still in view.

**T38 3D as a drawing.** The method is in its own file. The calculation first, with the cube, before anything on screen.

**T7 Schedules.** Every row knows its elements; every total is the sum of what is shown, rounded only at the end. *Check:* wall 4000 x 3000 with a window 1200 x 1500: 10.20 m² net, one side. Two storeys, hidden layers and a changed composite give the same total as adding by hand.

**T11 Connections.** An order decides who gives way: structure before core before finish, as with walls. Cut the body, not the drawing, so section, 3D and quantity agree. *Check:* no volume is counted twice: beam 250 x 400 through a column 300 x 300 is 300 shorter.

**T12 Editing in 3D.** The pointer gives a ray. Choose the plane by what is grabbed: side on its own level, top on the upright plane that faces me most. Keep the point where I grabbed, so nothing jumps at the start. Camera low: never let a small mouse move become 50 m. Same commands as in plan. Rebuild only the bodies that changed; clear the old ones from memory. *Check:* same edit in plan and 3D gives the same file.

**T14 CAD.** Units, base point, arcs and layers are what goes wrong. A file without units: guess from its size, show it, let me change it. Foreign drawing is one locked backdrop until I take lines out of it. *Check:* wall 4000 out and in: 4000.000 mm, arcs stay arcs. A broken file changes nothing. 20 MB doesn't freeze the screen: work in a worker.

## Later tools

**T17 Foundation.** Two elements: pad (point, belongs to a column) and strip with sloof (path, belongs to walls), linked, so they follow. Pads that overlap: join or say so. Depth from the ground, not from the storey. *Check:* pad 1000 x 1000 x 300 is 0.300 m³; move the column by 500: pad moves by 500, own offset stays.

**T19 Ramp.** One path with length along the middle; landings are level pieces of it. Curved: slope at the middle line, and show the steepest inner edge. *Check:* 1000 at 10 % is 10,000 without landings; two landings of 1500 make it 13,000. End height is exact.

**T21 Cladding areas.** An area on a face: distance along the wall and height, never in world coordinates. Then it survives moving and turning. Openings are subtracted with their reveals as an option. *Check:* 4000 x 3000 minus 1200 x 1500 is 10.20 m²; all areas of one face together never exceed the face.

**T22 Clash audit.** Boxes in a grid first, then real bodies, in a worker, only for what changed. Touching isn't a clash: ask for 1 mm at least. Remember "intended" by the pair of ids. *Check:* wall corners, slab on wall, door in its wall: nothing. Beam through a window: one.

**T24 Electrical.** Wires are links between things, not lines that lie there. The curve is calculated. *Check:* move a lamp: its wire follows. Copy a room: the copy is wired within itself, never to the old one. The drawn curve is never the length: see `design/installations.md`, also for T41 Plumbing.

**T25 Rainwater.** Water goes down the slope: area per eaves edge from `abilities/eaves.ts`, shared between outlets by the high points of the gutter. *Check:* the parts add up to the roof seen from above, never the sloped area. Formula and rain intensity are fields with a source, empty at first.

**T26 Parametric walls.** Add to the wall itself, not a second wall kind, so joints and openings keep working. 26a leaning, 26b stepped, 26c wavy. A cut at any height gives the outline there. An opening is cut upright through it. *Check:* 3000 high, leaning 10 degrees: top 529 aside, cut at 1100 is 194 aside. Volume equals the upright wall. All values 0: the file and the drawing are exactly as before.

**T27 Curtain wall.** Stored: path, height, rules for the lines, and exceptions by column and row. Lines from the rule get stable names, so my change to one panel survives another spacing; an exception that has no place left is listed, not lost. Corners: one post, turned to the middle. Doors are the door element, hosted. *Check:* 6000 x 3000 at 1500 both ways: 8 panels; glass plus visible frame is 18.00 m² in elevation. Bent path: no gap, no overlap at the corner. 40 x 20 panels: edit under 16 ms, in 3D as repeated parts.

**T28 Spiral and winding stairs.** The existing stair with another path, not a new element. Steps are equal **on the walking line**, 2 x rise + tread there. 28a spiral, 28b winders in a quarter or half turn, spread gently so no two edges meet in one point. Headroom measured under the turn above. *Check:* rise 3200, 18 risers of 177.8; walking line radius 700, 22.5 degrees each: tread 275, 2R+T 630, 17 treads turn 382.5 degrees. The last riser lands exactly on the slab. "NAIK" and the cut line right in plan, turned either way.

**T29 Quantities and prices.** Three separate things: amount (from bodies), item (my list or a loaded file), price (with date and place). Work items made of parts multiply through. *Check:* every total opens down to its elements. Change a wall: only its lines change. A missing price shows as missing and the total says "without 3 items", never 0. Rounding once, at the end.

**T30 Steel connections.** A detail between two or three members, linked to their ends. Stored: kind and sizes; the cut of the members follows. Bolts as repeated parts. Warn when a bolt lies outside a plate or in another bolt; no other judgement. *Check:* turn the beam by 5 degrees: plates, bolts and cut follow. Delete a member: the connection says what is missing. Plan, elevation and section of the detail at 1:10 with dimensions.

**T31 Rebar in 2D.** Bars live in the section of a beam, column, slab strip or footing: cover, stirrup, bars per side, zones along the length. Drawn as true circles and rounded stirrups. *Check:* beam 250 x 400, cover 30, stirrup 8: stirrup outside 190 x 340. Clear length 4000, first at 50, spacing 150: 27 stirrups. Weight from steel 7850 kg/m³: D16 is 1.578 kg per metre. Bending list: each mark once, total equals the drawing. Hooks, laps, least distances: fields, empty until I give a source.

**T32 IFC.** 32a out, 32b in. IFC4, millimetres, right tree: project, site, building, storeys. Real elements: walls with openings that void them, doors that fill the openings, layers with materials, rooms, quantities. Fixed ids from ours, so a second export updates in Archicad. In: what we know becomes ours, the rest a fixed body with its name, and a list says which. *Check:* out and in again: same number per kind, sizes within 0.1 mm, storey heights equal. No body for what can be a real element. A big file in a worker with a progress line and a way to stop.

## Keep these doors open
Also later: an interior project on top of a locked, linked BIM project (same file, "Interior"). **Don't build it.** But T16, T18, T21 and T24 hold on to faces and rooms through abilities, so they work on a linked building too.

Later there will be free shapes with true curves, made in a window of their own (`design/future-tools.md`, "3D sandbox"). **Don't build it.** But sections, hidden lines, joints, clash and quantities ask a solid for its cut, faces and volume, and never assume that every solid is a prism.

## Never, also when it would be quicker
- A picture of a thing instead of the thing.
- A second way to store, cut, snap, undo or list.
- A made-up standard, strength, price or product.
- "Works" in the report for something you only tested in code.
