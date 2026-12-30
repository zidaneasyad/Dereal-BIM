# My own tools, for later

My ideas from 28 December 2026. **None of these is being built now.** They're here so nothing is forgotten, and so the architecture leaves room for them. The numbers are the ones I used.

"Earliest" is the milestone that has to be finished first. See [milestones.md](../milestones.md).

## The list

### Structure

**1. Steel connections.** Plates, bolts and welds where profiled steel members meet, detailed properly.
- *Builds on:* beams and columns that say where they run and what their profile is.
- *Earliest:* after M6.
- *Keep in mind:* start with a few standard connections. An engineer approves the sizes.

**2. Rebar documentation.** Rebar that understands how beam, slab, column and foundation connect, using civil engineering knowledge or a basic standard. **Shown in 2D only**, so 3D stays light.
- *Builds on:* the same meeting points as steel connections, and the foundation tool.
- *Earliest:* after M6 and the foundation tool.
- *Keep in mind:* the relation between elements is the main part. The rules come from a standard such as SNI 2847 (check the current edition), and an engineer approves the result.

### Plan and site

**3. Custom plan cut-out for a mezzanine.** An area on the plan with its own cut height.
- *Builds on:* stories.
- *Earliest:* after stories, inside M6.

**10. Railing that also makes fences and gates.** One tool, with a gate as an opening in the fence.
- *Builds on:* the railing tool in M6. Fences and gates are part of its design from the start.
- *Earliest:* M6.

**11. Slope tool.** Ramps that run straight, along an arc, or in full circles.
- *Builds on:* paths that carry heights.
- *Earliest:* right after the stair connections (T36): [../handoff/T19.md](../handoff/T19.md).

**14. Location, sun and wind.** The project knows where it is and where north is.
- *Builds on:* the 3D view.
- *Earliest:* sun after M1, useful from M6.
- *Keep in mind:* sun and shadows can be calculated exactly. Wind would show the usual direction and strength from weather data. It wouldn't simulate air flowing around the building.

### Walls and finishes

**7. Parametric walls with unusual shapes.** Wavy, twisted, leaning or stepped, controlled by numbers.
- *Builds on:* a wall path with its own solid and its own look in plan.
- *Earliest:* after M6.
- *Keep in mind:* a wall shaped by numbers slides in. A wall shaped freely by hand, like clay, needs a change in the core.

**8. Painted or cladded walls with their own area.** I draw the area on the wall and choose the finish.
- *Builds on:* shapes that lie on a wall face, and elevations to draw them in.
- *Earliest:* after elevations, inside M6.

**9. Plinth tool.** A dedicated tool. It follows the walls of a room and stops at the doors.
- *Builds on:* rooms and wall faces.
- *Earliest:* after M4.

### Systems

**4. Rainwater system.** A dedicated tool for beautiful gutters that control how water flows: roof, gutter, outlet, downpipe, drain.
- *Builds on:* roof edges that know how much roof drains to them.
- *Earliest:* after roofs, inside M6.
- *Keep in mind:* it can warn when a gutter is too small or doesn't fall towards its outlet. Rainfall figures and sizing rules need a source.

**5. Electrical tool with a live diagram.** Switches, lamps and sockets that are really connected, and the notes are connected too. I see at once which switch turns on which lamp.
- *Builds on:* links between elements, and symbols.
- *Earliest:* after M5.
- *Keep in mind:* one connection drives the plan, the notes and the diagram, so they can't disagree.
- *The user's full idea, 29 December, with plumbing:* [installations.md](installations.md).

### Library, cost and checks

**6. Google Drive library for assets.** Surfaces, CAD blocks, products of one brand, and ready-made elements such as windows and doors. Example: I see a marble tile on a website and tell my AI to add it. It fills in the brand, price, size, picture and hatch by itself.
- *Builds on:* product information on every material, own hatches, and the AI connection.
- *Earliest:* after M3 and M5.
- *Keep in mind:* every price keeps its source and date. The AI shows me the filled-in card before saving.

**12. Publisher settings.** Named sets of sheets with their own size, order and file name.
- *Builds on:* sheets.
- *Earliest:* a simple version in M5.

**13. Clash audit.** A list of elements that run through each other, with a click to go there.
- *Builds on:* the solids that 3D already uses.
- *Earliest:* after M6.

**15. Quantities and price estimate.** The AI looks up current prices and module sizes, counts waste, and uses the current AHSP.
- *Builds on:* quantities from every element, and the Drive library.
- *Earliest:* after M5. Better with the library.
- *Keep in mind:* AHSP is revised from time to time, so the edition and region are always shown. Prices are estimates until I confirm them.

**16. Still thinking.** New ideas go here.

### Already planned as later tools

Ceiling (plafon) and foundation.

## Easiest to hardest

Claude's judgement on 28 December 2026, assuming M1 to M6 are finished. Nothing here is measured.

| Rank | Tool | Level | What makes it easy or hard |
|---|---|---|---|
| 1 | 12 Publisher settings | Easy | Only saved lists and choices. A simple version is in M5 |
| 2 | 9 Plinth | Easy | Follows walls and stops at doors, which the app already knows |
| 3 | 3 Mezzanine cut-out | Easy | One area with its own cut height. Planned in M6 |
| 4 | 10 Fences and gates | Easy | A variation of the railing. Planned in M6 |
| 5 | 14 Sun and wind | Easy to medium | Sun is known mathematics. Wind needs weather data |
| 6 | 8 Cladding and paint areas | Medium | Drawn on a wall face, around windows and corners |
| 7 | 11 Slope | Medium | Straight is easy. Arcs, full circles and landings are harder |
| 8 | 13 Clash audit | Medium | Finding overlaps is easy. Ignoring the intended ones is the work |
| 9 | 6 Drive library | Medium | Storing is easy. Reading any website correctly isn't |
| 10 | 5 Electrical | Medium to hard | Links are easy. Tidy wires and an automatic diagram are harder |
| 11 | 4 Rainwater | Hard | Falls, corners and outlets must work together, and look beautiful |
| 12 | 7 Parametric walls | Hard | Plan, section, openings and joints must all handle an unusual shape |
| 13 | 15 Prices with AHSP | Hard | Quantities are easy. Current prices, AHSP items and waste are hard to get right |
| 14 | 1 Steel connections | Very hard | Many connection types, each with its own details and rules |
| 15 | 2 Rebar | Very hard | Every element affects the others, and mistakes are a safety matter |

**Suggested first one:** the plinth. It's small, useful in every project, and a good test of whether a new tool really slides in.

## Parts from others

Looked at on 29 December 2026: [BimCraft](https://github.com/getcadcraft/bimcraft), Apache 2.0, a copy is in `scratch\bimcraft-engine-library\app\`. Our own code stays the core. A part is taken when it stands alone, does one job, and loads only when used. Licence and notice stay with it; the name BimCraft isn't used.

**Take, together with the tool that needs it**

| Part | For | File | Checked |
|---|---|---|---|
| DXF and DWG | Task T14 | `dxf-model.js`, `plan-dxf.js`, `dwg/` | Five blocks read, written as DWG and read again. Not opened in CAD yet |
| Curtain wall grid: panels, mullions, areas | Curtain wall | `curtain/layout.js`, `workplane/plane.js` | 6 x 3 m gives 8 panels. Border mullions not tried |
| Sun position | 14 Sun | `envir/solar.js` | Bandung, 21 March noon: 82.8 degrees, right |
| Steel profiles | 1 Steel connections, steel beams | `shapes/sections.js` | US, European and UK tables. **No Japanese or SNI sizes found**: WF has to be added from a real table |
| Hatches, `.pat` files | Materials, 6 Library | `draftkit/hatch*.js`, `patfile.js`, `geom.js` | 36 names listed, not drawn |
| Electrical symbols | 5 Electrical | `res-elec-symbols.js` | Looked at. Compare with what is used in Indonesia |
| Clash finding | 13 Clash audit | `clash.js` | Not tried |
| Steel stair, fence | 1, 10 | `steelstair/`, `fence/` | Not tried |
| IFC | IFC, last | `ifc/` (21 files) | Not tried. Compare with web-ifc then |

**Read, don't take:** `res-stair.js`, `model-curtain.js`, `res-terrain.js`, walls and rooms. Each pulls in 373 files with 86,000 lines, because everything there writes to one shared IFC model. Useful to read before we build the same thing: which cases exist, which limits, what goes wrong. For example spiral stairs, winders, curtain wall corners, terrain cut by a building.

**Ideas only, no code:** [Puter's Everything](https://github.com/HeyPuter/everything), looked at on 30 December 2026. Its front page says MIT, but CAD, Building Design, Parametric, Circuits and 3D carry their own AGPL licence. Copied or rewritten code would put our whole app under it. So: don't open its code, don't let an AI translate it. What a tool *does* is free to learn from; the ideas are in `handoff/LATER.md`.

**Before taking anything from anywhere:** read the licence in the folder itself, not only on the front page. MIT, BSD, ISC and Apache 2.0 are fine, with their notice. GPL, AGPL, "non-commercial" or no licence: no.

## 3D sandbox: its own window (idea of 29 December, not in the queue)

The user: "do simple thing that rhino or sketchup do, push n pull etc, and i want true curve, it can also do parametric, can it be executable, and it can connect directly to the DBIM but its separate, in case i just want to play around in 3d not the actual BIM-ing, its just like Morph tool but expand, but its open a dedicated window and UI".

**What it is:** a second, small app in the same project, with its own page, window and look. For playing with shapes. BIM Studio doesn't get heavier: it only knows how to show a finished shape.

| Part | Thought |
|---|---|
| **Making** | Draw on any face; push and pull; move, turn, scale, copy; follow a path; turn round an axis; loft; join, subtract, intersect; round and chamfer edges; shell |
| **True curves** | Arcs, circles and free curves are stored as curves and surfaces, never as facets. Facets are only made for the screen. |
| **Kernel** | See "How light can it be" below: recipe first, a real kernel only for what needs it |
| **Parametric** | Every step stays in a list with its numbers: change one, the rest is made again. Named numbers such as `width` and simple sums. Sliders. No node canvas at first |
| **Hands** | Same as BIM Studio: click, move, click; typing sets the exact number; `Esc` one step; right click. One new thing: push and pull on a face |
| **File** | Own file, `.dbim3d`, in the same Drive folder. Works without any BIM project |
| **Connection** | "Send to project": it stands there as an element **Shape**, linked to its file. Change it in the sandbox: the project offers the new version. In BIM Studio it has material, layer, storey, true cut in plan and section, volume in the schedule. "Edit shape" opens it in its window. Later: a face becomes a wall, slab or roof |
| **Own program** | First: "Install" in Chrome or Edge gives an own icon and window, for both apps, without extra work. A real `.exe` later, only when the browser is in the way |

**How light can it be** (looked up 29 December, not built or measured by us)

| Way | Download | True curves | Limits |
|---|---|---|---|
| **A. Recipe + Manifold** | under about 0.6 MB, whole package | The recipe keeps real arcs and curves; the screen shows fine facets. Manifold remembers which face each facet came from, so a drawing can use the real arc again | Rounding of any edge, and exact curves where two curved bodies meet |
| **B. OpenCascade, only the needed parts** | 2.4 MB in the maker's own example (full: 9 MB; `occt-wasm`: about 4.5) | Yes, everything, also STEP | Heavier, slower to start |
| **C. Young kernels in Rust**, such as `brepkit` | not published, to be measured | Yes | Young: may break on harder shapes |

**Choice: A first.** The file holds the *recipe* (outline with true arcs, pushed 200, hole of radius 40), never the facets. So the engine can be exchanged later without losing a shape. B loads only the first time a shape needs it, such as a rounded edge, and stays on the PC then. C is measured beside B when we get there. No surface is called exact when it isn't.

**First proof, before any screen:** a box with a round hole, one push of 200, the hole's radius changed afterwards. With A: under 16 ms a step, and the hole is a true circle in plan and section. Then the same with a rounded edge in B and C: time, size, failures written down.

### Magic wand: a shape becomes real elements
The user: "my ideal one is the element itself can interact like magic wand to recreate the shape in DBIM".
- Click a shape or one face, choose what it becomes: wall, slab, roof, column, beam, panel. The preview shows the real element; anything that differs is marked with the difference in mm.
- **The recipe makes this good:** an outline pushed up already is a slab, a thin upright one a wall, a line with a section a beam. True arcs stay arcs. No guessing from facets.
- By itself: a suggestion for every part with how sure it is, in one list to accept or change. What fits nothing stays a Shape and is listed.
- Both ways: outline of a slab or wall into the sandbox, change it there, back to the same element with its layer and links.
- Order when more than one fits: flat and thick as a floor = slab; upright and long = wall; upright and compact = column; lying and long = beam; sloped and flat = roof; thin, up to about 40 mm = panel.

**Doors that must stay open until then**
- A new kind of solid is a new file (`SolidMap` in `contracts.ts`). Sections, T38 and quantities ask a solid for its cut, faces and volume; they never assume that everything is a prism.
- Curves stay curves up to the last step before the screen.
- `core/`, tokens and icons don't depend on BIM Studio's screen, so the second app can use them.

## Interior: a project on top of a locked BIM project (idea of 29 December, not in the queue)

The user: "i think i need a DBIM for interior too, that fetch the BIM project and lock it, and then we create a interior or furniture modeller on it. without touching the BIM like hotlink in Archicad, also the tools are also different".

**Not a third app.** The same BIM Studio with another set of tools: `New interior project`, choose the building. Own file.

**The building under it**
- Linked, locked, a little lighter. It can be snapped to, measured, cut and dimensioned, never changed.
- Building changed: "The building has a newer version", what is different lights up, then I update. Interior parts hold on to its walls and rooms and follow; what lost its place is listed.
- Choose storeys or rooms. An apartment type made once can stand in several units.
- Something must change in the building: a note at the spot, which shows up in the BIM project. Not a secret edit.

**An interior designer thinks in rooms, faces and boards, not in walls and slabs**

| Tool | What it is |
|---|---|
| **Panel** | The basic piece: a board, lying, upright or facing. Thickness from its material, such as 18. Pulled between other boards, it fits itself in. Edge finish per side, grain direction, front and back finish |
| **Cabinet** | A box by width, height, depth, then divide: shelves, uprights, drawers, doors. Plinth, back, gaps. Click a compartment to change it. Parts stay real panels |
| **Joint** | Which board runs through, butt, mitre, groove; the gap between fronts |
| **Hardware** | Hinge, runner, handle, foot, as symbols with product and number |
| **Worktop** | Along the cabinets, overhang, cut-outs for sink and hob, upstand |
| **Wall finish** | Paint, tiles, panelling, slats, mirror, on a face of a room, up to a height or in a drawn area |
| **Floor finish** | Tiles or wood with pattern and start point, border, change of material, skirting |
| **Ceiling** | Levels, cove with light, shadow gap, access panel |
| **Light and power** | Lamps, switches and sockets with height from the floor, linked |
| **Loose furniture and objects** | From the library, with product, price and number |
| **Curtain, rug, art** | Simple, for the picture and the list |
| **Partition** | Light wall that belongs to the fit-out |

**Papers that come out:** furniture plan, floor finish plan, ceiling plan, light and switch plan; **four elevations of every room by one click**; a sheet for each piece of furniture (plan, front, side, section, 3D as lines) at 1:20 to 1:5; finish list, furniture list, hardware list, **cutting list of boards**; amounts and prices.

**Before building it:** ask one or two interior designers for a real set of drawings, and copy their order. The list above comes from what such sets usually hold, not from one source that is a rule.

**What is there already:** room and its faces, sections (elevations of a room), T18 ceiling, T21 finish areas, T16 plinth, T23 library, T24 electrical, T35 master layouts, T38 lines in 3D. New are the link to another project, the panel, the cabinet and the cutting list. So: first those, then this.

**Doors that must stay open**
- `PartRef` may later point into a linked project. Don't assume an id is always in this file.
- The dock is a list of tools, not fixed, so another set can stand there.
- Tools ask a wall or room for its faces, never for "a wall of this project".

## Portfolio: work goes to dereal.cc (idea of 29 December, not in the queue)

The app prepares a project for the user's own portfolio: pictures and matching line drawings from the same cameras, short texts, size from the rooms. One button, one yes. The standard and the way there: [portfolio-standard.md](portfolio-standard.md). After T38, which makes the line drawings.

## Is the door open?

I checked every idea against the architecture. The connecting method held up, but ten things were closed and are now open. Each idea has a small typed version that passes the check. They only prove that the parts fit, not that the tools work.

| Idea | Slides in? |
|---|---|
| 1 Steel connections, 2 Rebar | Yes, if beams, columns and slabs share their section from the start. That's now a rule |
| 3 Mezzanine cut-out | Yes, as an area that sets its own cut height |
| 4 Rainwater, 5 Electrical | Yes |
| 6 Drive library | Yes |
| 7 Unusual walls | Yes when shaped by numbers. No when shaped freely by hand |
| 8 Cladding, 9 Plinth | Yes |
| 10 Fences and gates, 11 Slope | Yes |
| 12 Publisher settings | Yes |
| 13 Clash, 14 Sun and wind, 15 Prices | Yes, as tools that read the whole project |

The technical list is in [architecture.md](architecture.md), section 23.
