# Essential BIM tools

The first thing to plan and build for [Personal Web BIM](personal-web-bim-pitch.md). Version 1, 28 December 2026.

## 1. The rule: an element isn't finished until I can change it

The earlier prototype could create 11 kinds of element. After placing one, I could change its settings, move it or its ends, duplicate it or delete it. There was no split, trim, offset, mirror or free rotation, and no way to add a corner to a slab.

It was also hard to improve. Elements were handled separately across nine different files, so one small improvement could mean edits in many places.

This plan turns that around:

- **Modifying comes first.** Drawing a wall is the easy half. Changing it ten times is the real work.
- **One element at a time.** Nothing new starts until I approve the current element.
- **One element, one file.** Its settings, plan look, 3D shape, section, quantities and edit points live together. Improving the wall means opening the wall file and nothing else.

## 2. Modify tools, shared by every element

These are built once and work on everything.

| Tool | How it works | Shortcut |
|---|---|---|
| **Settings** | Change any setting on one element, or on many at once | `Ctrl+T` or `Enter` |
| **Move** | Click from, click to, or type the distance | `Ctrl+D` |
| **Rotate** | Click the centre, then type or click the angle | `Ctrl+E` |
| **Mirror** | Click two points of the mirror line | `Ctrl+M` |
| **Multiply** | Repeat by number and spacing | `Ctrl+U` |
| **Stretch** | Click an end, edge or corner, then click its new place | Click a handle |
| **Split** | Cut at a point or along a line | |
| **Trim / extend** | Shorten or lengthen to meet another element | |
| **Offset** | Make a parallel copy, or push one edge in or out | |
| **Corners** | Add, remove, round or chamfer a corner | |
| **Pick up / apply** | Copy all settings from one element to another | `Alt+click`, `Ctrl+Alt+click` |
| **Find and select** | For example, "every 100 mm wall on story 2" | `Ctrl+F` |
| **Change type everywhere** | Edit a composite or profile once, and every element using it updates | |

Move, Rotate and Mirror each have a "keep the original" option, so there are no separate copy tools.

**Exact input.** While I draw or edit, a small tracker shows length and angle. I type a number to fix it and press `Tab` for the next one.

**Snapping.** Ends, corners, midpoints, crossings, edges, parallel, perpendicular and guide lines. `Shift` locks the direction.

**Clicks.** The first click selects and the second click acts. Nothing moves by holding and dragging. While something is selected, everything else is locked against misclicks.

## 3. The elements

| Element | What I can change after placing it | What updates by itself |
|---|---|---|
| **Grid** | Add, move, rename or remove an axis; spacing | Columns and dimensions attached to it |
| **Wall** | Ends, straight or curved, composite or thickness, reference line side, height, slant | Corner and T joints, doors in it, room areas, dimensions |
| **Door and window** | Type, size, sill, distance from either side, hinge and swing, kusen; move to another wall | The hole, the plan symbol, the schedule |
| **Opening** | Shape, size, depth; in a wall or a slab | The host element |
| **Column** | Profile, size, rotation, anchor point, height | Walls that meet it |
| **Beam** | Ends, profile, level, slope | Meeting points with columns and walls |
| **Slab** | Corners, curved edges, holes, build-up, level | Edges attached to walls |
| **Zone** | Name, number, finish, automatic or manual boundary | Area and room list |
| **Stair** | Straight, L, U or winder; width, number of steps, riser, tread, landing, direction | Step count when the story height changes, the hole in the slab above |
| **Railing** | Path, height, posts, infill | Follows its stair or slab edge |
| **Roof** | Type, pitch per edge, overhang, ridge, thickness, holes | Walls trimmed to its underside |
| **Curtain wall** | Grid spacing, single mullions, single panels, door panels | Joints with normal walls |
| **Object** | Size, rotation, swap for another | |

**Stories tie them together.** Walls and columns can be linked to the story above. Changing a floor height then updates everything linked to it, including the stair.

### Drawing tools
Dimension, level mark, text and label, line, fill, section, elevation, and sheet. Dimensions attach to elements, not to loose points, so they stay correct when something moves.

## 4. Pushing an element without breaking it

In Archicad, an unusual shape often ends as a Morph, and it stops being a real wall. Here, each edge of an element can carry its own change:

- **In plan:** curved, rounded or chamfered
- **In height:** sloped, stepped or following a roof
- **On vertical edges:** rounded, chamfered or tapered

A wall with a rounded vertical edge is still a wall. It keeps its composite, doors, joints and quantities. Removing the change brings the normal wall back.

Changes in plan and height come with each element. Vertical edges come in Step 6, because they affect 3D and sections the most.

## 5. The test every element must pass

I approve an element only when all ten work:

1. Draw it by clicking, and by typing exact sizes.
2. See a true preview, with its thickness and layers, before placing it.
3. Change every setting afterwards, on one and on many.
4. Move, rotate, mirror and multiply it.
5. Stretch, split, trim and offset it, where that makes sense.
6. Change a neighbour, and it still connects correctly.
7. Undo and redo any of these in one step.
8. Save, close and reopen, and get exactly the same drawing.
9. Print it to PDF with the right line weights and hatches.
10. Stay smooth in a two-storey house with 300 elements.

## 6. Order

| Step | Elements and tools | I approve it when |
|---|---|---|
| **1. The wall** | Wall, composites, all modify tools, tracker, snapping, saving, simple 3D and isometric views, settings | I can draw a messy plan of walls and fix it completely without redrawing one |
| **2. Rooms** | Door, window, opening, grid, column, slab, zone, all shown in 3D | A one-storey house changes shape and everything follows |
| **3. Documents** | Dimensions, text, fills, simple furniture blocks, sheets, PDF publishing | I send a client a real PDF |
| **4. Whole building** | Stories, beam, stair, railing, roof, section, elevation | A two-storey house has plans, a section and an elevation that agree |
| **5. AI inside the app** | Ask-and-preview editing, then new elements by request | AI adds kolom praktis as a new tool |
| **6. Detail** | Curtain wall, full object tool, vertical edge changes, RAB | A full DED set for one small house |
| **7. Last** | DXF and IFC export | Someone needs it |

**AI connection:** my own AI (Claude Code or Antigravity) can use every finished tool from the end of Step 1. An element isn't finished until AI can also create it, change it and read it back.

**Added later, each as its own tool:** ceiling (plafon), foundation and rebar.

Step 1 is only the wall because it contains almost every hard problem: joints, layers, snapping, editing and saving. Once the wall is right, the other elements reuse the same tools.
