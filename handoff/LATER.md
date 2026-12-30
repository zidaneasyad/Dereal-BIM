# T16 to T32, and T41. My own tools, and the last big ones

Short briefs. **`COMPLEX.md` has the method and the test numbers for the hard ones.** Read the same number in `design/future-tools.md` and `design/architecture.md` section 23 first. Each tool is one folder in `src/modules/` (an element) or `src/studies/` (reads the whole project), so it can be taken out again without harm.

**For all of them**
- **Each is an extra tool as in T44:** off at the start, loaded when it's switched on, never in the first download.
- **Never make up a standard, a price or a rating.** SNI, AHSP, rainfall, bolt and bar rules, steel sizes, wind: only from a source you really opened, with name, edition, date and link stored beside the number. No source: leave the field empty for the user, and say so on screen. Results that concern safety carry one quiet line: "Check by an engineer".
- **Relations** as in `design/relations.md`: each tool says what it holds to, and what holds to it.
- Heavy parts load with `import()`.
- Plan first, then section and elevation, then 3D. Light solids.
- Everything can be modified afterwards. That is the point of this app.

**In the order of the table.** T19, the ramp, moved forward to right after T36: see `T19.md`.

| Task | Tool | Done when |
|---|---|---|
| T16 | **Plinth** (9): follows the walls of a room, stops at doors, profile and height | Move a wall or door: it follows. Length per room in the schedule |
| T17 | **Foundation** ([T17.md](T17.md)): pads with pedestal and piles, strips, raft; footplate under columns, continuous stone footing and sloof under walls, on the Pondasi storey | Move a column or wall: its footing follows. Section shows depth and layers. **Also carries the foot of a stair (T36)** |
| T18 | **Ceiling** (plafon): from a room, height, drop with cove, grid or panels, ceiling plan as a view | Follows the room. Section shows it. m² in the schedule |
| T24 | **Electrical** (5), with the shared base for installations. Two or three commits. Read `design/installations.md` | Needs T7 and T18. A lamp without switch or power is flagged. Cable: 6000 in the example there, 6.60 m with waste |
| T41 | **Plumbing** on the same base: clean water, waste, soil; WC and basin are objects with connections. Read `design/installations.md` | Needs T24. A WC without soil pipe is flagged. Diagram and pipe schedule by themselves. No 3D |
| T20 | **Sun** (14): place, north, date and hour; shadows in 3D and plan; hours of sun per room. BimCraft's `envir/solar.js` may be taken | Bandung, 21 March, noon: sun 82.8 degrees high. Wind only as a rose from a file the user gives |
| T21 | **Cladding and paint areas** (8): an area drawn on a wall face, in elevation or 3D, around openings, with its own finish | Move the window: the area adapts. m² per finish |
| T22 | **Clash audit** (13): list of elements that run through each other, one click goes there, "intended" is remembered | Wall in wall joint isn't reported; a beam through a window is |
| T23 | **Library of assets** (6): materials, blocks, products with brand, size, price, date, link and picture, in the Drive folder that already works | Works without Drive too. A project opens without the library |
| T25 | **Gutter and downpipe** (4), a visible part of the design, not plumbing: complex profiles on roof edges, between roofs, on slabs; downpipe with its own route ([T25.md](T25.md)). No fall; water in drawings, never in 3D | Change the roof: gutter and pipe follow. The section shows the water |
| T56 | **Planting** ([T56.md](T56.md)): eight famous trees and plants first, then shrubs, beds and hedges, grown from rules | Limits and checks are in the task |
| T57 | **Working together,** in steps. A: "in use by" when a project in a shared folder (NAS or Drive) is open elsewhere, with "open to look". B: each person writes their own changes in the shared folder, the app joins them per element, the same element changed twice is asked. C: live with cursors through a small room on the Cloudflare account that hosts the app; needs a sign-in and a look at its prices first | Two people on two computers in one project: nothing is ever lost, and no server for A and B |
| T26 | **Parametric walls** (7): stepped and wavy by numbers (leaning is an essential now, T45), with openings and joints at the ends | Straight again with value 0. Plan is the true cut at 1100 |
| T27 | **Curtain wall**: grid by spacing or number, mullions, panels glass, solid or door; edit one line or panel. BimCraft's `curtain/layout.js` may be taken | 6 x 3 m at 1500 gives 8 panels. Schedule of glass |
| T28 | **Spiral and curved stairs**, with winders | Comfortable at the walking line, sentence when the inner end is too narrow |
| T29 | **Quantities and price estimate** (15): from all elements, own unit prices and AHSP items that the user types or loads from a file | No price invented. Every line says where its amount comes from, click shows the elements |
| T30 | **Steel connections** (1): profiles, end plate, fin plate, base plate, bolts, as details with dimensions | Follows both members. Sizes typed by the user, no strength claimed |
| T31 | **Rebar in 2D** (2): bars and stirrups in beam, column, slab and footing, details and bending list. No 3D | Follows the section and cover. Rules as fields, empty until given |
| T32 | **IFC out, then in**: storeys, walls, openings, slabs, columns, beams, roofs, stairs, rooms. BimCraft's `ifc/` may be taken | Read back: same counts and sizes. The user opens it in Archicad |

## The layout editor comes first
**T49**, masters and layouts like InDesign or Figma: see `T49.md`. Before T16. It isn't an extra tool: it is always there.

## Ideas from other apps (30 December, all for later)
Seen in the feature list of Puter's Building Design. **Only the idea: never open or copy its code, see "Parts from others" in `design/future-tools.md`.** Not in an order yet, and no task file. Claude writes one when the user picks it.

| Idea | What it gives |
|---|---|
| **Distances I can type** | A selected element shows its distance to its neighbours. Type a new one: it moves. Claude's first choice |
| **Equal and locked spacing** | Three windows stay evenly spaced, a corridor stays 1500, also when walls move. Builds on the relations of T11 |
| **Section box in 3D** | Cut the model open with a box, pull its sides |
| **Existing, demolished, new** | For renovation: a status per element with its own look, a filter per view |
| **Problems list** | Everything that is wrong in one list, one click goes there. T22 joins it |
| **Rooms coloured by use** | By type, storey or size, with a legend, in plan and section |
| **Select all of the same type** | On this storey or everywhere. Saved selections |
| **Design options** | Two or three variants beside each other in one project, choose one |
| **Revision clouds** | A cloud, a number and a list on the layout |
| **Truss** | Between two points, by type, height and number of fields |
| **Terrain** | From points or contour lines, cut and filled by the building |
