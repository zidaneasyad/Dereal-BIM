# Milestones

Paused on 28 December 2026. **The design is done. No app code exists yet.**

Each milestone ends with something I can open and try. The next one starts only after I approve it.

## Where we are

| Done | File |
|---|---|
| The idea | [personal-web-bim-pitch.md](personal-web-bim-pitch.md) |
| Every tool and setting | [design/tool-trees.md](design/tool-trees.md) |
| Architecture, file format, module system, AI control | [design/architecture.md](design/architecture.md) |
| The look, with a mock I can click | [design/ui.md](design/ui.md), [design/ui-mock.html](design/ui-mock.html) |
| My own later tools | [design/future-tools.md](design/future-tools.md) |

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

Open this folder and say: **"Continue with M1 from milestones.md."**

**For the agent that continues:**
1. Read this file, then `design/architecture.md` sections 17 to 21 (files, build order, tests, risks). Use `design/contracts.ts` as it is.
2. **Routing agreed: balanced.** Opus for wall joints, for the wall with its editing tools, and for modules with AI commands. Sonnet for the base and file format, plan drawing, 3D, and saving. I recommended Opus for the screen and a first look at M1; the user answered "balanced all", so confirm both in one line before starting.
3. **Ask before downloading.** The npm packages were proposed but not approved yet: Preact, Signals, Vite, Vitest, TypeScript, three.js with its types, idb-keyval. About 32 MB plus what they depend on, into a new `app/` folder here.
4. Build the two risky parts first: the joint solver with its timing (21 ms measured, 16 ms allowed for a whole edit), and the test of saving into the Drive folder on `G:`.
5. The joint prototype and its tests are in `design/joint-prototype/`. Typed samples of the later tools are in `design/door-proof/`. The mock's source is in `design/mock-source/`; rebuild it there with `python build3.py`. It's a reference for the look, not code to build on.
6. The computer has 16 threads but was low on free memory, so run only two or three workers at a time.

**Personal project, not Enzyme**
- The code, the packages and the running app stay on this PC, on drive `C:`. Never in the Enzyme Dropbox, and never under an Enzyme account or repository.
- Only my drawings go to Google Drive. Before the first save test, ask me whether `G:` is my personal Google account.

**Known weak spots**
- 3D and isometric are for looking, selecting and settings. Drawing and editing stay in plan.
- About 9% of random joints with curved walls didn't close cleanly in the prototype. The design gives those a square cut and a warning, but that isn't built yet.
- Saving straight into the Drive folder isn't tested.
- Whether Chrome remembers the permission for the AI connection isn't tested.
