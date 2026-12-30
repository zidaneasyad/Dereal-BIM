# The plan: what's done, what connects, what's next

29 December 2026, 10:00. This is the one overview. Details are in the linked files. [handoff/BOARD.md](handoff/BOARD.md) says who is working on what.

## 1. What's done and what's not

**Done** = in the app and tested once. I still have to approve the feel.

| Tool | State | Still open |
|---|---|---|
| Wall | Done | Leaning (T45) |
| Grid | Done | On every storey, in section, elevation and 3D (T46); curved axes |
| Door, window, opening | Done | Copy to another wall; two openings in one place are only marked red |
| Column, beam | Done | Leaning, and sizes that keep their ratio (T45); beam ends at the face of a column; steel profiles from a library |
| Slab | Done | Sloped slab (T45); pattern start point; message when its room is open |
| Zone (room) | Done | Colour by category |
| Stair | Done | Spiral; "TURUN" on the storey above |
| Roof | Done | Curved edges; roof windows; flat roof is black in 3D |
| Railing, fence, gate | Done | Gate with the same slats as its fence; on a stair |
| Furniture | Done, 17 blocks | Own blocks, CAD blocks |
| Dimension, text, line, fill | Done | Level mark, label |
| Section, elevation | Done, first version | Dimensions that follow; four elevations at once; editing inside |
| Groups, direct editing, plus and minus area | Done | |
| Composites and materials | Done | Favorites list; profiles |
| 2D, 3D, isometric | Done | Editing in 3D works but is rough |
| View Map, layouts, PDF, publisher | Done | Becomes the panel on the right (section 3) |
| Saving in Google Drive | Done | |
| **AI connection** | Built, last fixes | Test with a fresh AI, then in the app |
| **Storeys** | Next | With Foundation and Roof as special types |
| Schedules: doors, windows, rooms | Not started | |
| Measuring tape | Not started | |
| Curtain wall | Not started | |
| CAD: DXF and DWG | Task T14 | Import and export |
| IFC | Last | |

My own later tools (steel connections, rebar, rainwater, electrical and so on) are in [design/future-tools.md](design/future-tools.md). They come after this list.

## 2. What is connected with what

When the thing on the left changes, the things on the right follow.

| When this changes | This follows today | This should follow later |
|---|---|---|
| **Wall** | Joints, doors and windows, room area, slab that follows the room, dimensions, sections, 3D, layouts | Plinth, cladding |
| **Storey height** | | Walls, columns, stairs, roof, upper storeys, sections |
| **Room** | Its slab | Ceiling, room schedule, plinth, electrical |
| **Slab** | | Beam below it, foundation |
| **Stair** | The hole in the slab above it | Railing, storey above |
| **Roof** | Walls that end under it | Gutters and downpipes |
| **Axis** | Dimensions | Columns and beams that stay on it |
| **Beam and column** | | Each other's ends, rebar, steel connections |
| **Railing** | Its posts and gates | |
| **Composite or material** | Every element that uses it | Prices, quantities |
| **Section line** | Its section or elevation | Dimensions and notes in it |
| **Any element** | Saved views, layouts, PDF | Schedules, price estimate |

**The biggest gaps:** storeys, columns that stay on their axis, dimensions in sections, and stair with railing.

## 3. The new screen

| Left | Middle | Right |
|---|---|---|
| **Element properties.** Appears when something is selected or a tool is active | The drawing | **Navigator.** Everything I can open |

**Navigator, from top to bottom**
1. Storeys: click to go there. Shows its type and height
2. Sections
3. Elevations
4. Saved views, for plan, 3D and sections
5. Layouts
6. Publisher sets

One click opens. The item I'm in is lit. Settings of a view or storey open right there, below it. The panel folds away to a thin strip, and stays the way I left it. It replaces the View Map list in the bottom dock.

**On a small laptop** both panels together take about 540 of 1440 pixels. So the drawing never jumps, and each side folds separately.

## 4. Properties you can see

The aim: I understand a setting by looking at it, without reading.

| Element | Shown as a picture |
|---|---|
| **Wall** | Its layers drawn as a section, with the reference line on it. Wall end and corner as small sketches |
| **Door, window** | A small live front view and plan. Clicking the hinge or the opening side in the picture changes it. Types as thumbnails |
| **Stair** | Small plan and section with riser and tread written on it. Straight, L, U and landing or turning steps as icons |
| **Roof** | Small 3D sketch of hip, gable, shed and flat. A pitch triangle I can type in |
| **Slab, column, beam** | Section with its sizes on it |
| **Railing, gate** | Thumbnails of the styles, and one bay with its posts |
| **Furniture** | Thumbnails of all blocks |
| **Material** | Colour, hatch and later its picture |

**Rule:** the pictures are drawn by the same code as the drawing itself, so they're always right and add little weight. Sizes in a picture can be clicked and typed.

## 5. Measuring tape: `M`

- `M`, click, click: the distance. More clicks: each part and the total. Closed shape: also the area and perimeter.
- Shows straight distance, horizontal and vertical part, and angle. Snaps like drawing does.
- Works in plan, sections and 3D, where it also shows the height difference.
- Leaves nothing in the drawing. `Enter` turns the measurement into a real dimension. `Esc` clears it.
- **The Dimension tool moves from `M` to `J`**, because `M` can only do one thing.

## 6. Storeys with a type

Every storey has a type, which I can change at any time. The type only sets sensible starting values and what the plan shows.

| Type | What is special |
|---|---|
| **Foundation** (Pondasi) | Below ±0.00. Plan looks down on footings, sloof and columns; ground hatch. New walls get their base from the foundation. Ready for my foundation tool |
| **Normal floor** (Lantai) | As now: cut at 1100, ceiling height, linked to the storey above |
| **Mezzanine** | Belongs to a floor, own cut-out in the plan |
| **Roof** (Atap) | Roof plan seen from above without a cut: roof shown solid with arrows and pitch, walls below hidden or thin. Ready for gutters |

Each storey also has: name, level, height, cut height, which storey shows through as trace, and its usual layer combination.

## 7. Order

**Antigravity builds everything. Claude writes down beforehand what it expects, compares, and sends back what falls short.** The rules for that are in [handoff/STANDARD.md](handoff/STANDARD.md).

| # | What | Result |
|---|---|---|
| | AI connection (T2), waits for Claude's review | Claude or Antigravity draws in the open app |
| 1 | Storeys, with types (T3), about half done | Two-storey houses |
| 2 | New screen and home page (T8) | Everything in its place |
| 3 | CAD in and out (T14) | My CAD blocks as furniture, a DWG under the plan, drawings out as DWG and DXF |
| 4 | Measuring tape (T9) | `M` |
| 5 | Better sections: dimensions that follow, four elevations at once (T4) | A drawing set without repair work |
| 6 | Schedules, and the mezzanine cut-out (T7) | Door, window and room lists on a layout |
| 7 | Properties you can see: wall, door, window (T10) | Sets the style |
| 8 | Columns on axes, beam ends, railing on stairs, level mark, label (T11) | The missing connections |
| 9 | Properties you can see: all the rest (T13) | |
| 10 | Editing in 3D as good as in plan (T12) | |
| 11 | My own tools from the list | Later |

Antigravity may work at most two tasks ahead of Claude's review. T8 and T10 are about taste: what builds on them waits until they're accepted.

**Not now:** curtain wall, spiral stairs, IFC, "Ask AI" inside the app.

## 8. Decided on 29 December

1. Dimension moves to `J`, `M` is the measuring tape.
2. The navigator is open when I start. The app starts with a **home page**: my projects with a small picture, name and date, "New project" and "Open file". One click opens.
3. Claude may go over 60% this week, but as little as possible: Antigravity builds, Claude reviews and sends back. Since 09:45 that also counts for the tasks that were Claude's.
4. Column, beam, slab, roof, stair and railing each have their own button. Gate stays with railing.
5. Finished small parts are taken from BimCraft (open source): CAD first, others with their tool. Walls, stairs, storeys and editing stay our own. The list is in [design/future-tools.md](design/future-tools.md), "Parts from others".
