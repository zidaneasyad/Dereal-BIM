# The plan: what's done, what connects, what's next

## The vision
Architects always have to find workarounds. Here every tool is semantic and takes the intention directly: "this, here, connected to that and that." A connection is a fact in the model and everything follows it. A needed workaround counts as a fault.

**AI first, then the screen (the user, 2 January 2027).** For every tool: first the sentence someone would say, then a command that means exactly that, then a fresh AI that does it with only the guide and without a workaround. Only then buttons and handles, which run the same command. Never the other way round. The five steps: [T65](handoff/T65.md).

**Next (31 December):** [T60](handoff/T60.md), how every element is held and moved, then the 19 points in [T61-elements](handoff/T61-elements.md).

30 December 2026, evening. This is the one overview. The order of work is the queue in [handoff/CLOUD.md](handoff/CLOUD.md); what Antigravity does now is in [handoff/START.md](handoff/START.md).

## 1. What's done and what's not

**Done** = in the app and reviewed by Claude. The user still approves the feel.

### Done
| Part | What works |
|---|---|
| **Building** | Wall, door, window, opening, column, beam, slab, stair, roof (nodes, gable, edge forms), railing, fence and gate, room, grid, storeys with types, furniture (17 blocks), one tree |
| **Changing** | Move, copy, rotate, mirror, stretch, nodes and sides, plus and minus area, groups, unweld, align by hovering |
| **Drawings** | Sections and elevations with dimensions that follow, 3D documents in real lines, several cut planes, hatches, distance fading, room labels |
| **Paper** | Saved views, layouts, own master layouts, PDF, publisher |
| **App** | Home page, properties left, navigator right, measuring tape, saving into a folder (Drive for desktop), online at the user's own address |
| **AI** | The first connection works with the open app |

### Built, not accepted yet
| Task | State |
|---|---|
| T55 pipette and syringe | Claude still has to try it on screen |
| T50 speed, surfaces, true curves | Speed holds. Curves in a PDF still to be looked at |
| T51 five looks with shadow | Plan repaired. **A section with shadows freezes on a big building: goes back** ([D1-review.md](handoff/D1-review.md)) |

### Not done: the essentials, 11 tasks

Package 3 (T47, T46, T48, T7, T10) was accepted on 31 December.

| Package | Tasks |
|---|---|
| **D. Drawings** (3) | T52 section perspective, cut open, lifted apart. T53 earth, water and sky. T54 people, vehicles, furniture |
| **4. Connections** (4) | T11 missing connections. T36 stair on beam, slab, foundation. T19 ramp. T13 visual properties: the rest |
| **5. Last** (4) | T12 editing in 3D. T45 slanted elements and their end faces. T14 DXF and DWG. T15 leftovers |

**Then it's published again.**

### After the essentials
1. **Open for everybody:** T43 AI with full control through MCP, T44 tools as modules, T49 layout editor.
2. **Working together,** T57: first "in use by", then joined changes, then live. See section 9.
3. **Extra tools** ([LATER.md](handoff/LATER.md)): foundation T17, gutter T25, planting T56, ceiling, electrical, plumbing, sun, quantities and prices, curtain wall, steel, rebar, IFC and the others.

## 2. What is connected with what

When the thing on the left changes, the things on the right follow.

| When this changes | This follows today | This should follow later |
|---|---|---|
| **Wall** | Joints, doors and windows, room area, slab that follows the room, dimensions, sections, 3D, layouts | Plinth, cladding |
| **Storey height** | Walls, columns, upper storeys, sections | |
| **Room** | Its slab | Ceiling, room schedule, plinth, electrical |
| **Slab** | | Beam below it, foundation |
| **Stair** | The hole in the slab above it | Railing, storey above |
| **Roof** | Walls that end under it | Gutters and downpipes (T25) |
| **Axis** | Dimensions | Columns and beams that stay on it |
| **Beam and column** | | Each other's ends, rebar, steel connections |
| **Railing** | Its posts and gates | |
| **Composite or material** | Every element that uses it | Prices, quantities |
| **Section line** | Its section or elevation, dimensions in it | |
| **Any element** | Saved views, layouts, PDF | Schedules, price estimate |

**The biggest gaps:** columns that stay on their axis, beam ends, and stair with railing (T11, T36).

## 3. The new screen
Built (T8). The first description is in [milestones.md](milestones.md).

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
Built (T9). The first description is in [milestones.md](milestones.md).

## 6. Storeys with a type
Built (T3). The first description is in [milestones.md](milestones.md).

## 7. The next steps

| # | Who | What |
|---|---|---|
| 1 | Antigravity | Repair the section with shadows, then T52, T53, T54, then stop |
| 2 | Claude | Finish the review of T55, T50, T51 with that repair, and look at T52 to T54 |
| 3 | Antigravity | Package 3, review, package 4, review, package 5, review |
| 4 | Claude | Publish, new pictures in the README |

## 8. Decided
1. Antigravity builds, Claude writes what it expects, reviews and merges.
2. Dimension is `J`, `M` is the measuring tape. Every kind of element has its own button; gate stays with railing.
3. One public app: a light BIM as the backbone, extra tools as modules, off at the start. Personal things are settings, never code.
4. AI through MCP, never with a key in the app.
5. Published again only when the essentials are done. No fixed limit for the size of the app: it opens at once and an edit stays under 16 ms.
6. Parts taken from BimCraft are listed in [design/future-tools.md](design/future-tools.md).
7. Planting, gutter and foundation come after the essentials. A gutter has no fall; water shows in drawings, never in 3D.

## 9. A small studio in one project
- **Today: one person at a time per project.** Two computers can open the same file, but two changed versions aren't joined: a second copy is kept.
- **Accounts:** each person their own Google account, and one shared folder. Google's rules for Workspace don't allow several people in one user account.
- **Way:** T57 in [LATER.md](handoff/LATER.md). Each person writes only their own changes file, so no two computers ever write the same file. That works on a NAS and in Drive, without a server.
