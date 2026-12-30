# BIM Studio

A light BIM drawing app that runs in your browser, on your own computer. Draw plans with real walls, doors, slabs, roofs and stairs, see them in 3D and in section, put them on layouts and make a PDF.

No account, no server, no subscription. Your drawings are files in a folder you choose.

> **Early version.** It works, but parts are missing and there will be mistakes. Keep copies of your work, and don't rely on it alone for a real building.

![A two-storey house in 3D](design/screenshots/3d.jpg)

| Plan | Section |
|---|---|
| ![Floor plan with grid, rooms and dimensions](design/screenshots/plan.jpg) | ![Section through the same house](design/screenshots/section.jpg) |

![An A2 layout with two plans, a section and a perspective](design/screenshots/layout.jpg)

*One small test house, made with the app's own commands. The project file is 4 KB. The app itself starts empty.*

## What it does

- **Draws with real elements.** Wall corners join by themselves, and what belongs to a wall follows it.
- **2D, 3D and sections of one model.** Change it in one, and the others follow. The 3D view turns all the way round, also below the ground to see the foundation.
- **Layouts and PDF** with several views at their own scale, title block, north arrow and scale bar.
- **Click, move, click.** No hold and drag. Keys and terms are close to Archicad's.

Not there yet: DXF and IFC, tables, and working together on one file. A 3D view on a layout is still a picture; plans and sections are real lines. It's made for a desktop with a mouse, not for a phone.

## Tools

**Draw**

| Tool | Key | What it makes |
|---|---|---|
| Grid | `G` | One axis, or a whole set from distances such as `6000, 4000` |
| Wall | `W` | Chain, single, rectangle or curved. Brick, light block, concrete, gypsum, with their layers |
| Door | `D` | Single, double, sliding or folding |
| Window | `N` | Fixed, casement, sliding or top-hung, in one or more panels |
| Opening | `O` | A hole through a wall |
| Column | `C` | Rectangular or round, one by one or on all grid crossings |
| Beam | `B` | Straight, curved, chain, or between two supports. Rectangle or I |
| Slab | `S` | Polygon, rectangle or from a room, with holes |
| Roof | `R` | Hip, gable, shed or flat. Walls can be cut to it |
| Stair | `T` | Concrete, steel or wood, with steps worked out from the height |
| Railing, gate | `H` | Railing, balcony, glass or fence, with posts. Gates stand in a fence |
| Zone | `Z` | A room with name, number and area |
| Object | `I` | Beds, sofas, tables, kitchen, bathroom |
| Dimension | `M` | Chains that follow the elements |
| Text, line, fill | `X` `L` `F` | For what the model doesn't show |
| Section, elevation | `K` | A live drawing of the model |

**Change:** move `Ctrl+D`, rotate `Ctrl+E`, mirror `Ctrl+M`, multiply `Ctrl+U`, stretch `Ctrl+H`, split `Ctrl+K`, trim and extend `Ctrl+J`, offset `Ctrl+I`, add or take away an area, add, round or chamfer a corner, curve an edge, group `Ctrl+G`. With `Shift` as well, move, rotate and mirror keep the original.

**Look:** plan `F2`, 3D `F3`, isometric `F4`, fit `Home`, snap `Q`. Pan with the middle mouse button; with `Shift` it turns the 3D view.

**Organise:** storeys, layers and layer combinations, drawing styles, materials and wall build-ups, favourites, saved views, layouts, publisher sets.

## Specs

| | |
|---|---|
| Runs in | Chrome or Edge, on a desktop |
| Size | 174 KB for the first download, about 365 KB for everything (compressed) |
| Server, account | None |
| Units | Millimetres, kept to 0.1 mm |
| Project file | `.dbim`, with automatic earlier versions |
| Paper | A4 to A0, PDF to scale |
| 3D | three.js, loaded only when you open it |
| Interface | English, with Indonesian names for materials and layers |
| Checks | 202 automatic tests |

## Use it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer, and Chrome or Edge. Other browsers can't save into a folder.

1. On this page choose **Code**, **Download ZIP**.
2. **Unpack it first:** right-click the ZIP, **Extract All**. It can't start from inside the ZIP.
3. **Windows:** double-click `Start BIM Studio.cmd`. Windows may ask whether you trust a downloaded file: read it first if you like, it's short.

   **Mac and Linux:** in a terminal, in the unpacked folder: `node app/scripts/start.mjs`

The first start needs internet and takes a minute or two. Then the app opens by itself at `http://localhost:5180`, and later starts work without internet. **Keep the black window open while you work;** closing it stops the app.

`localhost` means "this computer": the address only works on the computer where the black window is open.

**It doesn't open?** The black window says why. If it doesn't help, copy its text into an [issue](https://github.com/zidaneasyad/Dereal-BIM/issues).

**Your drawings:** choose a folder once, on your disk or one that is synced, such as Google Drive for desktop. Until you do, drawings are only in this browser, and clearing its data deletes them.

**A newer version:** download it again into a new folder. Your drawings stay where they are.

## The `.dbim` file

One project is one `.dbim` file: compressed text (gzip), in millimetres, meant to open in later versions too. It's this app's own format, not an exchange format, and has nothing to do with the open [dotbim](https://dotbim.net) format (`.bim`). How it's built: [design/architecture.md](design/architecture.md).

## Put it on your own website

`npm run build` makes plain files in `app/dist`, which any web host can serve. `app/wrangler.jsonc` belongs to the author's own site: change the name and address before you use it.

## For builders

TypeScript, Preact and three.js. Every element is one folder in `app/src/modules/`.

```sh
cd app
npm run dev      # http://localhost:3000, also open to your local network
npm run check    # types, tests, size and rules
```

| | |
|---|---|
| How it's built, and why | [design/architecture.md](design/architecture.md) |
| Rules for people and AI agents | [AGENTS.md](AGENTS.md) |
| What comes next | [handoff/CLOUD.md](handoff/CLOUD.md), [design/future-tools.md](design/future-tools.md) |

Made by one architect with AI: Gemini and Claude write the code, Claude reviews it, the architect decides. Ideas and mistakes are welcome under **Issues**. There's no promise of an answer or a date.

## License

[MIT](LICENSE): use it, change it and share it, also for paid work. There's no warranty.

It uses [Preact](https://preactjs.com) and Preact Signals (MIT), [three.js](https://threejs.org) (MIT) and [idb-keyval](https://github.com/jakearchibald/idb-keyval) (Apache 2.0).
