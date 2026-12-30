# Milestones

Updated 28 December 2026, 23:00, after the night build. **The app exists and works from the first wall to a PDF.** Now it needs my approval.

Each milestone ends with something I can open and try. The next one starts only after I approve it.

**Start the app:** double-click `Start BIM Studio.cmd` in this folder. Keep the black window open while working.

## Where we are

| Milestone | State |
|---|---|
| M1. First walls | Built, waiting for my approval |
| M2. The wall, complete, with an editor for composites and materials | Built, waiting for my approval |
| M3. My AI connected | Not started. All commands it needs exist |
| M4. Rooms | Built, waiting for my approval |
| M5. Documents, layouts, PDF, View Map, publisher | Built with furniture blocks, waiting for my approval. No schedules yet |
| M6. Whole building | Beam, stairs, roofs, sections and elevations built on 29 December, waiting for my approval. Storeys and railings in progress |
| M7. AI inside the app | Not started |

**Where my projects are:** in the browser I use for the app, on this computer. Another browser doesn't see them. Until saving to Google Drive works, use "Save file" in the project menu for a copy.

**Added on 29 December:** groups (automatic for everything drawn in one operation), Group `Ctrl+G`, Ungroup `Ctrl+Shift+G`, Suspend groups `Alt+G`; Offset moved to `Ctrl+I`; an orange reference line; pan and orbit in one movement. **M3, M6 and Google Drive saving are built by Antigravity and reviewed by Claude.**

### Decided during the night, for me to check
1. Moving a wall leaves its neighbours. Pushing the middle of a wall takes them along.
2. Showing or hiding a layer is an undo step.
3. Doors and windows of the same size share a mark, such as P1.
4. 3D is always in daylight, also in the dark theme.
5. A frame on a layout keeps showing what I placed, even when I draw elsewhere.
6. If something on a sheet has a problem, the app warns before publishing but lets me go on.

### Known weak spots
- A slab that follows a room keeps its old outline, without a message, when the room is opened.
- Dragging a wall in a plan with 40 or more doors takes about 21 ms. The goal is 16.
- About 1 in 100 odd joints doesn't close cleanly, nearly all with curved walls. They get a square cut and a warning.
- 3D pictures on a sheet have a very light grey background instead of pure white.
- The small palette of a dimension offers a few tools that don't fit it.
- Not tried by a person yet: a real mouse with a middle button, touchpad, a real print on paper.
- No list of Favorites yet. The command exists, the screen doesn't.
- Furniture is resized in the panel, not by dragging its corners. A block that overlaps a wall covers it.
- An axis, a door or a wall can't be drawn on a second storey yet; that comes with M6.

## The app

| Milestone | What I can do | I approve it when | Claude's time (rough) |
|---|---|---|---|
| **M1. First walls** | Draw walls that join by themselves, zoom, see them in 2D, 3D and isometric, save to my Drive folder | Drawing feels right | 1 h |
| **M2. The wall, complete** | Every editing tool, composites, settings, backups | I can draw a messy plan and fix it without redrawing a wall | 1 h |
| **M3. My AI connected** | Claude Code or Antigravity draws and changes walls in the open app | A fresh AI passes the 8 test tasks | 30–45 min |
| **M4. Rooms** | Doors, windows, openings, Grid tool, columns, slabs, zones | A one-storey house changes shape and everything follows | 2–3 h |
| **M5. Documents** | Dimensions, text, fills, furniture blocks, sheets, PDF, simple publisher sets, first schedules | I send a client a real PDF | 2 h |
| **M6. Whole building** | Stories, beams, stairs, railings with fences and gates, roofs, sections, elevations, mezzanine cut-out | A two-storey house has plans, a section and an elevation that agree | 4–6 h |
| **M7. AI inside the app** | An "Ask AI" panel, and new tools by request | AI adds kolom praktis as a new tool | 2 h |

These times are guesses, and they leave out my own reviewing. I doubled the first estimates because the design phase took longer than expected.

## My own tools

After M6 I can choose any order. This is the suggested one, because each group helps the next.

| Group | Tools | Why here |
|---|---|---|
| **A. Library and finishes** | 6 Drive library, 8 cladding and paint, 9 plinth, ceiling | Used in every project, and prices need the library |
| **B. Rainwater** | 4 rainwater system | Roofs are fresh, and it's my favourite |
| **C. Site** | 11 slope, 14 location with sun and wind | Independent of the rest |
| **D. Electrical** | 5 electrical with live diagram | Needs rooms, ceiling and symbols |
| **E. Structure** | Foundation, 2 rebar, 1 steel connections | The hardest group, and needs an engineer's input |
| **F. Cost and checks** | 15 quantities and prices with AHSP, 13 clash audit | Best when most elements exist |
| **G. Special** | 7 parametric walls, curtain wall, full object tool | When a project asks for it |
| **Last** | DXF and IFC export | When someone needs it |

Tools 3, 10 and 12 aren't in this table because they're already inside M5 and M6.

## To continue

Open this folder and say what to change, or: **"M1 to M5 approved, continue with milestones.md."**

**For the agent that continues:**
1. Read this file and `AGENTS.md` (rules for every agent). Open work and who does it: `handoff/BOARD.md`. Then only what you need: `design/architecture.md`, `app/src/contracts.ts`, which is the current contract (`design/contracts.ts` is the older plan).
2. In `app/`: `npm run dev` (port 5180), `npx vitest run`, `npx tsc --noEmit -p .`, `npm run build` (fails above 150 KB). After a change, build again so the starter shows it.
3. **Routing agreed: balanced.** Opus for geometry, editing and the screen; Sonnet for the rest. Packages and local git were approved. No remote, nothing goes online.
4. Memory on this PC is low: two or three workers, one test command at a time.
5. Next, after my approval: the test of saving into the Drive folder (needs my click), M3, then M6.

**Personal project**
- The code, the packages and the running app stay on this PC, on drive `C:`. Never in storage or an account of an employer.
- Only my drawings go to Google Drive. That is my personal account.

# Moved from the plan on 30 December, all built

## The new screen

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

## Measuring tape: `M`

- `M`, click, click: the distance. More clicks: each part and the total. Closed shape: also the area and perimeter.
- Shows straight distance, horizontal and vertical part, and angle. Snaps like drawing does.
- Works in plan, sections and 3D, where it also shows the height difference.
- Leaves nothing in the drawing. `Enter` turns the measurement into a real dimension. `Esc` clears it.
- **The Dimension tool moves from `M` to `J`**, because `M` can only do one thing.

## Storeys with a type

Every storey has a type, which I can change at any time. The type only sets sensible starting values and what the plan shows.

| Type | What is special |
|---|---|
| **Foundation** (Pondasi) | Below ±0.00. Plan looks down on footings, sloof and columns; ground hatch. New walls get their base from the foundation. Ready for my foundation tool |
| **Normal floor** (Lantai) | As now: cut at 1100, ceiling height, linked to the storey above |
| **Mezzanine** | Belongs to a floor, own cut-out in the plan |
| **Roof** (Atap) | Roof plan seen from above without a cut: roof shown solid with arrows and pitch, walls below hidden or thin. Ready for gutters |

Each storey also has: name, level, height, cut height, which storey shows through as trace, and its usual layer combination.
