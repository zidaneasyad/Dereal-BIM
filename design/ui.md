# Interface design

For [Personal Web BIM](../personal-web-bim-pitch.md). Covers every tool in [tool-trees.md](tool-trees.md). Version 3, 28 December 2026: view buttons, zoom, 3D and Isometric, Settings, and a Grid button of its own.

See it: open [ui-mock.html](ui-mock.html) in Chrome or Edge. Zoom, pan, select, draw a wall, turn it in 3D, change the settings. All colours and sizes are in [tokens.css](tokens.css).

## 1. The idea

**The drawing is the interface.** Two slim docks float over it: tools on top, view settings at the bottom. Both collapse. The panel is there only when it has something to say.

Three choices give the app its own character:

1. **Selection is ink, not a box.** A selected wall is redrawn in blue, with its hatch, plaster and joints. A preview is drawn the same way, so what I see before clicking is what I get.
2. **Composites are drawn, never just named.** Wherever a build-up appears, it is a small true section. All of them share one scale, so a 180 wall looks thicker than a 130 wall in the list.
3. **Tool icons are small pieces of a plan.** Cut parts are heavy or solid, seen parts are light, as in the drawing.

**Learned from others.** From Rayon's public page: a near-white canvas, a very faint grid, smooth corners and one strong colour. From Synaps' public page: thin blue selection lines and small quiet labels on a white canvas. Synaps shows more than twenty icons in one column, which is what the groups below avoid. I saw only their public pages, not the apps in use.

## 2. The screen

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Rumah A ⌄ ↶ ↷ Saved     ┌ tools ───────────── ^ ┐                    │
│ ┌──────────┐                                          ┌────────────┐ │
│ │ Wall     │                                          │ Navigator  │ │
│ │ Position │                                          │  Storeys   │ │
│ │ Shape    │               the drawing                │  Sections  │ │
│ │ Build-up │                                          │  Elevations│ │
│ │ Look     │                                          │  Views     │ │
│ │ Info     │                                          │  Layouts   │ │
│ └──────────┘                                          │  Publisher │ │
│                                                       └────────────┘ │
│           ┌ [2D|3D|Iso]  1:50  layers  style  snap  v ┐            ⚙ │
└──────────────────────────────────────────────────────────────────────┘
```

| Place | What is there |
|---|---|
| **Home page** | Shown when the app opens fresh: projects from browser and Drive as cards with plan thumbnails, newest first, plus New project and Open file. Reloading returns to the open project |
| **Top centre** | Tool dock: drawing tools (separate buttons for Column, Beam, Slab, Roof, Stair, Railing), or modify tools when something is selected |
| **Bottom centre** | View dock: 2D, 3D and Isometric buttons, scale (or 3D storeys), layers, drawing style, snap, suspend groups |
| **Left** (swaps with right via Panel side) | Properties panel, 272 px wide, as tall as its content. Absent when nothing is selected and no tool runs. Folds independently to a thin strip |
| **Right** (swaps with left via Panel side) | Navigator: Storeys, Sections, Elevations, Saved views, Layouts, Publisher sets. One click opens, current is lit, settings open inline below each item. Folds independently to a thin strip |
| **Top left** | Project name (returns to Home), project menu, undo, redo, save state. Plain text on the plan. In 3D it gets a small surface, so it stays readable on any sky |
| **Bottom right** | Settings, one quiet gear. Always there, also when both docks are collapsed |
| **Everywhere else** | Drawing |

### The two docks

They share one style and work like Archicad's toolbox and Quick Options bar, only smaller.

| | Open | Collapsed | Collapsed shows | Shortcut |
|---|---|---|---|---|
| **Top** | 44 px | 30 px | The active tool | `Ctrl+↑` |
| **Bottom** | 36 px | 26 px | 2D, 3D, Isometric, story and scale, all still usable | `Ctrl+↓` |

Each sits 8 px from the window edge. Open, they use 96 of 720 px together. Collapsed, 72.

- **Handle:** a small arrow at the right end of each dock. In the collapsed top dock, clicking the tool icon opens it too.
- **They only change when I ask.** Never on their own, not while drawing and not when the pointer comes near. The choice is remembered on this computer.
- **The drawing doesn't move** when a dock changes. Neither does the panel. All tool keys work while the dock is collapsed.
- **Lists** open downwards from the top dock and upwards from the bottom dock. They scroll if the window is short, and never cover a dock.
- **The arrow button and the handle stay in the same place** when the top dock switches between drawing and modify tools, whenever the whole dock fits.

**Fit leaves room for everything.** Zoom to fit centres the drawing between the two open docks and beside the panel's strip, even when they are collapsed or absent. So nothing that appears can cover what I fitted.

### 2D, 3D and Isometric

Three joined buttons at the left end of the bottom dock. One click each, and the current one is dark. They stay in the collapsed dock.

| Button | Shows | Shortcut |
|---|---|---|
| **2D** | The plan | `F2` |
| **3D** | Perspective, turned freely (`-88°` to `+88°`) | `F3`; `Shift+F3` looks from straight below and back |
| **Iso** | Parallel projection, turned freely | `F4` gives a true isometric corner from above; `Shift+F4` from below; again for the next corner |

**Cut planes in 3D and isometric** (`ui/cuts.ts`). The button Cut in the bottom dock switches all of them on and off; the arrow beside it has the kind, the place and the fading. Each plane is a thin frame around the building. It lights up under the pointer at its edge, and anywhere where nothing stands. The first click selects, the second one picks it up and it goes with the pointer; the round handles at its sides turn it, in steps that hold at every 15 degrees. `Ctrl` copies while moving or turning. `Space` opens it from the other side, `Delete` removes it, right click offers all of it. What lies behind all planes stays, so two of them open a corner, and a copy moved inwards keeps the slice in between. A copy moved outwards switches the first one off, or nothing of it would be seen. Hatches that take long are left out while a plane moves and come back when it rests.

- **The buttons say how I look. The story control beside them says what I look at.** So 3D is no longer in the story list. When a section, sheet or schedule is open, none of the three is marked, and clicking one goes back to the building.
- **On a layout, 3D and Isometric views are vector lines and fills** (no raster image): the Navigator View settings offer **Looks** (Lines, White, Colour, Shaded cubes), **Pattern** (material hatch on/off), and **Cut** (Off, Storey, Line, Height). Isometric keeps true scale and scale bar; perspective shows size only.
- Switching keeps the selection, the zoom and the middle of the screen. If the whole building was fitted, it's fitted again.
- **3D and Isometric work like the plan**, with the same clicks, tools, palette and tracker. Greyed there: tools whose result 3D doesn't show (grid, zone, dimension, text, line, fill), and the scale. Box selection is only in the plan.
- **Alignments in every view:** 3D snaps to visible corners, edge middles, column centres and edge crossings (with remembered points and heights). Pulling heights in 3D or sections shows nearby storey lines with names and clears them after the click. Sections and elevations snap to visible geometry, storey lines, and axes when Grid is shown. `Q` turns all snapping off, `Shift` locks direction, and a typed number wins.
- **Visual properties picture:** walls, doors, and windows show a quiet clickable picture at the top of the panel (lazy-loaded after the first plan). Click any size to edit inline (`Enter` commits, `Tab` advances), hover to highlight the matching field, click wall reference lines (right-click: move only the line), click door hinge or plan side, and click window panes to cycle Fixed, Casement, Sliding, or Awning.

### Settings

The gear, or `Ctrl+,`. Settings use the same panel place as everything else, so there's never a second panel. The gear, `Esc` or the cross closes it. If something was selected, its settings come back.

| Group | Settings | Starts as |
|---|---|---|
| **Workspace** | Top dock, bottom dock, properties, navigator, panel side, size (compact, normal), auto-group | All open, left, normal, on |
| **Theme** | Light, dark, surprise me (another style at every start and every click); the styles are folded behind it and open while one is worn | Light |
| **Motion** | Motion on or off; pixel light alive, quiet or off | On, alive |
| **Units** | Length in mm, cm or m; decimals; angles are in degrees | mm, 0 |
| **Background grid** | Off, dots or lines; spacing; strength; snap to it | Dots, 1000, mid, off |
| **3D** | Sky: plain, soft or a colour. Ground: solid, see-through or off, colour, level. Shadows | Soft, solid, neutral, -300, on |

- Every change shows at once. There is no Save or Apply button.
- In 2D the 3D group starts closed. In 3D the Background grid group does.
- **Units change typing and reading only.** The file stays in mm. Choosing cm sets 1 decimal and m sets 3, so no millimetre is hidden unless I ask. Dimensions on the drawing follow the drawing style, not this setting.
- Six ready colours each for sky and ground, no colour wheel.
- **Compact** makes docks, rows and text a little smaller. It is meant for small screens.
- Panel on the left: it starts under the project name.

### Small windows

| Window | What changes |
|---|---|
| About 1130 px and wider | Nothing. Dock in the centre, panel at the top right |
| Narrower | The panel starts under the top dock |
| Under about 1070 px | The top dock moves right, so it clears the project name |
| When buttons still don't fit | The last ones go into one "more" button at the end, as a list with icon, name and key. The same for the bottom dock |

At 770 x 480 only Pick up and Delete go into "more", and only while something is selected. The panel ends above the bottom dock and scrolls.

Drawing text smaller than about 7 px on screen isn't drawn. It returns when I zoom in.

### The four states

| State | Top dock | Panel | Canvas |
|---|---|---|---|
| **Nothing selected** | Drawing tools | None | Drawing only |
| **Drawing a wall** | Wall is blue | Wall settings for the next wall, with drawing methods on top | Preview, snap marker, guide line, tracker |
| **One wall selected** | Modify tools | That wall's settings | Wall in blue ink, handles; small palette after a second click |
| **Several selected** | Modify tools | Tabs by kind ("3 walls", "1 door"); different values show "Various" | All in blue ink, no handles |

### How 22 drawing tools and 14 modify tools fit in the top dock

The top dock has two faces and shows the one that can be used:

- **Nothing selected: drawing tools.** 13 buttons hold all 22 tools. A small corner mark means the button holds a group. Clicking it starts the tool shown and opens the group as a list with icon, name and key. The button remembers the last tool used.
- **Something selected: modify tools.** 14 buttons plus "Done". Settings is the panel itself, and Find sits in the Select group.

| Button | Group | Room for later |
|---|---|---|
| Select | Select, Find and select | |
| **Grid** | Grid: structural axes with bubbles | |
| Wall | Wall, Curtain wall | |
| Door | Door | |
| Window | Window, Opening | |
| Column | Column, Beam | Foundation, Rebar |
| Slab | Slab, Roof | Ceiling |
| Stair | Stair, Railing, Gate | |
| Zone | Zone | |
| Object | Object | |
| Dimension | Dimension, Level mark | |
| Text | Text, Label, Line, Fill | |
| Section | Section, Elevation | |

**Groups.** What a tool draws in one go becomes a group: a rectangle, a chain, a set of axes. A click takes the whole group, and a second click works on the member under the pointer. "Suspend groups" (`Alt+G`) lets a click take one member. Its button is blue while on, also in the collapsed bottom dock. A selected group has one thin dashed blue frame.

Later tools join a group, so the dock doesn't grow. Step 5 adds one button for Ask AI and one group, "Mine", for elements added by AI. The dock is then 15 buttons, about 620 px wide.

**Grid is not the background grid.** Grid is a tool: it makes axes that belong to the building, get printed and carry dimensions. The background grid is only a pattern on the canvas and lives in Settings. The interface always uses the full name "Background grid".

**About "greyed, never hidden".** Inside each face nothing is ever removed: with a door selected, Rotate, Split, Trim, Offset and Corners stay in place, greyed. The drawing tools do leave while something is selected, because everything else is locked then. Their keys still work: `W` clears the selection and starts a wall.

**Before their build step,** tools aren't in the dock at all. A greyed tool always means "not for this selection", never "not built yet".

## 3. Components

### Docks
- Top: buttons 34 px, icons 20 px. A running tool is solid blue. Blue is used nowhere else in either dock.
- Bottom: 28 px controls that show their current value as text. Only layers and drawing style carry an icon, because their names look alike. Snap and guide lines are icons only.
- Snap on has a grey background, snap off has none.
- Resting on a button for 0.35 s shows its name and key. This is the only hint in the app. It disappears on a click and never shows while that button's list is open.

### Settings panel
- Five groups in fixed order: Position, Shape, Build-up, Look, Info. The same for every element, so the hand learns the places.
- Position and Build-up start open. A closed group shows its value on the right ("Straight", "From material"), so most checks need no click. Each group stays as I left it.
- In mm there are no unit labels. In cm or m a small unit stands at the right end of each field. Angles show the degree sign.
- When a modify tool runs, its options appear at the top of the panel, such as "Keep original".
- Too tall for the space: the panel scrolls, the title stays. It never runs under a dock.
- The star opens Favorites for that element.

### Number field
- One click selects the whole value, so typing replaces it. A second click places the caret.
- Empty is allowed while typing. Leaving it empty brings the old value back.
- Sums work: `1200+150`, `3000/2`. So does another unit typed after the number: `60cm`, `1.2m`. Comma and point both work.
- `Tab` applies and moves on, `Enter` applies and stays, `Esc` restores.
- Up and down arrows change by 10, with `Shift` by 100.
- Mixed values show "Various". Typing sets them all. One entry is one undo step.
- The mock's fields work this way. Try them.

### Lists
Our own list, never the browser's. Same look as every other menu. Arrow keys and typing the first letter work.

### Composite picker
- Opens to the left of the panel, beside the wall.
- Each row: drawn section, name by block thickness, finished thickness on the right.
- Resting on a row previews it on the selected walls. Clicking applies it.
- "Edit this composite" opens it in the panel. Saving asks how many walls change, then previews the result.

### Tracker
- A small box below and right of the cursor. Two fields: Length and Angle. A tool can swap in others (Radius, Height, Width).
- Typing a digit goes straight into the first field. `Tab` for the next, `Enter` places.
- It moves to the other side of the cursor near a dock, the panel or a window edge, and never covers the snap point.

### Snap markers

| Snap | Marker |
|---|---|
| End, corner | Small square |
| Midpoint | Triangle |
| Crossing | X |
| Centre | Circle with dot |
| Edge, face, reference line, axis | Short bar along the line |
| Direction, guide | Dotted line, with circle and cross at the cursor |

One marker at a time, always blue, with its name in small text ("End", "In line with W-009").

### Handles
- Ends and corners: 9 px rounded squares. Edge middles: short bars. Hinge and outside face: a small flip arrow.
- The reference line of a selected or new wall or beam is orange (`--d-ref`) over the blue, and a column has an orange dot where it was placed. Choosing another side moves the element, never the line. Only on screen, never on a sheet or in a PDF.
- White fill, blue outline. They keep their size at any zoom and react within 8 px.
- Click to pick up, click to place.
- Under the pointer a node of the selection grows and turns blue, and a side gets a thick blue line. The mouse pointer changes along: that is what the next click takes.
- In something thin, such as a wall seen from far, the outer thirds are its sides and the middle is all of it.
- In 3D nodes show through everything, at the bottom and the top; only at the top when both would touch.

### Small palette
- **The second click acts at once.** A node or a side moves with the pointer, a body moves everything that is selected, and the palette appears beside the spot with the running action in blue. The next click places it. Clicking again where it was taken changes nothing.
- Another icon switches the action and starts from the same spot. `F` steps through them. Icons that need no more clicks, such as Remove, work at once.
- It stands diagonally beside the spot, so it isn't above, below or beside the pointer, nor on the way a side goes. When the pointer moves on, it waits under the tools. When the pointer crosses it without a click, it steps aside too. The preview stands still while the pointer is on it.
- `Esc` stops the action and keeps the selection. `Esc` again lets go.
- With several elements or a group selected, a node or side belongs to the member under the pointer, and a body moves all of them. While groups are suspended, a click on another element goes straight to it.

| Clicked | Palette, the first one runs |
|---|---|
| Node | Move, Round, Chamfer, Remove, Leave apart or Join. Only Move and Join at an end that meets nothing |
| Side of an area | Push, Add a node here, Curve, Straighten, Offset all sides, Add an area, Take away an area |
| Side of a wall, line or beam | Push, Add a node here, Curve, Straighten, Move, Copy |
| Body | Move, Copy, Rotate, Mirror; for areas Add and Take away an area; then what the element itself offers (swap sides, cut a hole, follow the walls) |
| Door, window, opening | Body: Move along, Copy, and its own. Jamb: the width |
| In 3D: top or bottom | Height or Base, then the same as Body. `Height` is also on sides and bodies |
| In 3D: node with a height | Move, Up and down, then as above |

### Layers
- The bottom dock shows the current combination. Clicking opens one list: combinations on top, layers below with eye and lock.
- The lock appears on hover, or always when a layer is locked. A hidden layer is grey.
- After a manual change the name reads "Denah arsitektur, changed" and offers Update or Save as new.

### Story, view and scale
- The first control in the bottom dock opens one list: storeys (top to bottom, with type, level, and inline settings that can move to the right navigator in T8), views, sections and elevations, sheets, schedules.
- The same list has the switches for Trace (`Alt+F2`) and Edges above.
- `Ctrl+PageUp` and `Ctrl+PageDown` switch storey in the same frame, keeping centre and zoom.
- In 3D and Isometric, the bottom dock adds `All storeys` / `Up to <current storey>` and `Ground` (solid, see-through, or off). From below, solid and see-through are both a faint sheet, so the ground level stays readable; off is off.
- Scale lists 1:20, 1:50, 1:100, 1:200. It changes line detail and text size, not the zoom.

### Snap and guide lines
- The magnet turns all snapping on or off with one click.
- Guide lines opens a short list: place one, remove all. While placing, thin rulers show along the canvas edges: click a ruler, then click the place.

### Save state
One word beside the project name. No icon, no spinner.

| Word | Meaning |
|---|---|
| Saved | In the Drive folder |
| Saving | Being written |
| Saved here | Kept on this computer; the Drive folder can't be reached |
| Two versions | A choice is needed |

### Two versions
- "Two versions" turns bold and opens a card once. I can close it and keep drawing.
- The card names the computer, time and number of changes for each. "Continue this one" or "Look at it". The other goes to backups. Nothing is deleted.

### Gentle warning
- The element stays exactly as I set it, drawn in red. A dashed outline shows the size it wants, and a small label says the numbers: "1100 wide, room for 970".
- When selected, the panel says it once and offers one fix: "Make it 970".
- No pop-up, sound or blocking. It clears itself when the wall is long enough. If it's off screen, nothing chases me. A check before publishing lists what is still red.

## 4. Visual rules

### Colour

| Role | Light | Dark |
|---|---|---|
| Canvas | `#fafaf9` | `#1f1f21` |
| Dock, panel, menus | `#ffffff` | `#2b2b2e` |
| Text | `#1c1c1e` | `#f2f2f0` |
| Quiet text | `#5d5d62` | `#b0b0b5` |
| **Accent, blueprint blue** | `#2354d8` | `#86a6ff` |
| Warning | `#bf2f1c` | `#ff9482` |
| Reference line | `#d9730d` | `#ffb35c` |

- Blue means one thing: "this is what you are working on". Red means one thing: "this no longer fits".
- All text pairs pass WCAG AA (4.5 to 1). The lowest is 4.8, quiet text on a hovered field in dark. Greyed icons are lighter on purpose.
- The dark theme is for the screen. PDFs always use the drawing style's own colours.

**No frosted glass.** The research recipe had translucent, blurred surfaces. I left it out: hatch lines showing through a panel make both harder to read, and the browser must redo the blur on every pan. Solid surfaces are calmer and lighter.

### Type
Segoe UI Variable, already in Windows 11; Segoe UI on older Windows. Nothing to download. Sizes 11.5, 13 and 15 px, in regular and semibold only. Figures all have the same width, so columns of numbers line up.

The PDF needs a font file to embed. Choose it with the drawing styles in Step 3, and check Segoe's licence before embedding it.

### Space and corners
- Steps of 4 px. 16 px from the window edge.
- Radius: surfaces 14, buttons 8, fields 6. With G2 corners these become about 20, 11 and 8, because a smooth corner looks tighter.
- `class="g2"` turns on the smooth corner. Chrome and Edge 159 both draw it. Other browsers show a normal round corner.

### Shadow
One soft shadow for everything that floats, plus a thin edge line. No shadow inside the panel. In dark, the edge line does most of the work.

### Motion
- Buttons sink in 70 ms, marks and switches slide in about 200 ms, panels and sections open and close in 200 ms, digits roll in 220 ms, a new theme crosses the window in 480 ms. That is all.
- The drawing never animates. Previews follow the cursor in the same frame.
- What I do happens at once, only the look follows. Every time is a token in `app.css` and is zero unless the page has the class `mv` (Motion on, and no "reduce motion" in Windows). New motion uses those tokens or `src/ui/motion.ts`.
- Nothing keeps running. The pixel light blinks while I work, sleeps after 12 seconds without me, and then no timer and no frame is left.
- Motion only listens and draws. It never touches a tool, a command, a snap, a preview or the model, and a fault in it never reaches them.
- The pixel light says only what is true. Its small pictures (41 by 7 dots) are all in `src/ui/light-pictures.ts`, by the element a tool makes; no picture, no reaction.

### An AI at work

- **AI** stands beside Settings. Waiting is an open dot, asking a square, connected a full dot, lost two short lines; the tooltip says it in words.
- The card shows what really happened, at most five lines: Read, Tried, Placed, Changed, Checked, Not done. No command names, nothing about what the AI thinks.
- What it read lights up for a moment in the plan. What it only tries is an outline in the accent colour, problems in the warning colour.
- The light at the bottom and along the boxes takes `--w1` to `--w3` of the style. It fades two seconds after the last call, and then nothing runs. With Motion off there is only the card and the dot.

### Themes

A theme is one folder in `app/src/themes/`, with one line in `list.ts`. Nothing else names it.

- `look.css`: the tokens under `[data-skin=name]`, then a few shape rules under `:root[data-skin=name]`. The first also dress the card in Settings, the second only the app. Ornament stays at the edges and takes no space: `box-shadow`, `border-image` with an outset, or `::before` and `::after` beside a dock.
- `icons.ts`: by the names in `ui/icons.tsx`. `x` is solid, `k` and `g` let the ground show through, `a` has the accent. What is missing falls back.
- `index.ts`: light or dark drawing, its colours on the canvas and in 3D, and the lettering to wait for.
- Lettering with `size-adjust`, so words are as wide as in the normal look, and its licence next to it.
- `tests/t64.test.ts` checks the contrast and prints which icons fall back.

## 5. The drawing on screen

Default style: DED hitam-putih.

| Line | On paper | On screen | Used for |
|---|---|---|---|
| Cut | 0.50 | 1.7 px | Core of cut walls, columns, slabs |
| Edge | 0.25 | 1 px | Plaster face, kusen, steps, things seen |
| Fine | 0.13 | 0.6 px | Hatch, tiles, door swing, axes |

Screen lines keep these widths at 100% zoom and closer, and get thinner when zoomed out.

**At 1:50: plaster and core are both visible**
- The heavy line goes around the core, not the plaster.
- It is drawn on the inside of the core face. That keeps the 15 mm plaster gap clear.
- Plaster is white with a thin outer line. It wraps free ends and returns into door and window openings.
- The core has a pale tint under its hatch, so walls read as one shape from a distance.
- Walls of the same material merge with no line between them.

**At 1:100 and smaller:** one solid poche to the finished face. No plaster, hatch or tiles. Try it: click `1:50` in the mock.

**Hatches** are measured on paper, so they stay right at any scale.

| Material | Hatch |
|---|---|
| Bata ringan | Single 45 lines, about 1.2 mm apart |
| Bata merah | Pairs of 45 lines, closer |
| Beton | Solid when narrower than about 4 mm on paper, otherwise 45 lines with dots |
| Gypsum partition | Empty with stud lines |
| Plaster, spesi | None |

**Background grid.** Starts as one very pale dot per metre. Lines are available in Settings and are as pale. The floor covers both, so they never run through a room. When I zoom out, the steps grow so they stay at least 9 px apart.

**Furniture and patterns** use the fine grey, so walls always win.

**Selection** as in section 1. **Preview** is the same at 85% strength.

### 3D and Isometric

The same drawing, standing up. It is made from the same walls and openings as the plan.

- White walls, thin dark edges, one soft light. Faces away from the light are greyer. No textures.
- **The tops of the walls are solid black, like poche in a plan.** Rooms read at once, and it ties the three views together.
- **There is no roof in this mock.** I look into the rooms from above. When the Roof tool exists, a roof needs a quick way to hide; layers can do that.
- Doors stand open as in the plan. Furniture is plain blocks.
- Selected walls turn blue here too, with blue tops and edges.
- Shadows fall on floor and ground, not on walls. Enough to feel the height.
- The ground fades into the sky. No horizon line.
- Edges keep about 1 px at any zoom and get thinner when far away.

**Heights.** Pulling the top edge or top face changes the height, or the level when there is no height to change. Pulling the bottom moves the base and leaves the top. A setting says with `rises` that it does this, so new elements get it by themselves.
- A node moves flat, in the level plane it lies in. `V` or its button switches to up and down and back. **Only one of them runs:** switching puts the node back where it was, so going to the button never moves it sideways. On a wall that slopes its top or bottom; on a beam it is the height of that point.
- **Point at any corner or edge to take it over**, however high or far it is: pulling up takes its height, drawing and moving come straight above or below it. A dotted line shows from where.
- Straight up, heights catch the tops, bottoms and ends of everything else, the stories and the top of the last story, named beside the marker ("Top of W-003"). Otherwise they round to 10 mm. From almost straight above the pointer says nothing about height: type it.
- While something is in the air: a dashed line down to the floor, a small cross there, and the way it went in plan. The height stands beside the marker.
- A new element is drawn at the level it will have. A door or window follows the wall face under the pointer, and its swing is drawn on the floor.

In the mock this is a small painter written in the page. It draws one picture when something changes, then stops. It shows the look and isn't the app's 3D engine.

## 6. Keyboard and mouse

**Rules**
1. One letter starts a drawing tool. `Ctrl` with a letter changes something. The modify keys sit on one row, `D F H J K L`, with `G` for groups and `I` for Offset.
2. Archicad habits stay where the plan names them: `Ctrl+T, D, E, M, U`, and `Alt+click`.
3. `Shift` with Move, Rotate or Mirror keeps the original.
4. Letters go to a field while it has focus. Digits go to the tracker while a tool runs.
5. Every control can be reached with `Tab` and shows a 2 px blue ring. Icons have spoken names.

**Keys whose meaning depends on the moment**

| Key | Nothing running | While drawing or modifying | In a field |
|---|---|---|---|
| `Enter` | Focus the first setting of the selection | Finish or place | Apply |
| `Esc` | Deselect | Step back one click | Restore old value |
| `Tab` | Step through overlapping elements under the cursor | Next tracker field | Next field |
| `Space` | Flip the selected wall, door or window | Flip side or hinge of the preview | Not used |
| `Shift` | Add to selection with a click | Lock direction | Bigger steps with arrows |
| `F` | Fill tool | Next action from the clicked spot, while the palette is there | Not used |
| `V` | Free | In 3D: flat, or up and down | Not used |

`Space` on a door goes round its four positions: hinge left or right, swing in or out.

**Mouse**

| Action | 2D | 3D | Isometric |
|---|---|---|---|
| Wheel | Zoom at the pointer | Same | Same |
| Middle button | Pan | Pan in screen plane | Pan in screen plane |
| Middle button twice | Fit | Fit | Fit |
| `Shift` + middle button | Pan | Turn and tilt (`-88°` to `+88°`) | Turn and tilt (`-88°` to `+88°`) |
| `Shift` + wheel | Move sideways | Same | Same |
| Arrow keys | Pan | Same | Same |
| Right click | Context menu at pointer (never browser menu outside text fields); right drag does nothing | Same | Same |

- `Shift+F10` or `ContextMenu` opens the context menu from the keyboard; arrows, first letters, `Enter`, and `Esc` navigate it.
- `Ctrl+C` / `Ctrl+V` copies elements (with hosted openings) and pastes at the pointer across storeys and open projects. `Ctrl+A` selects all visible elements on the active storey.
- `Shift` can be pressed or let go while the middle button stays down: it switches between pan and turn at once. Turning goes around the 3D middle of the selection, else the 3D point under the pointer, else the 3D middle of the visible model.
- The middle button is the one hold-and-drag. It never touches an element.
- Zoom stops at 1.5 px per mm close up, and when the house is about 100 px wide far away.
- Handles, palette and tracker keep their size and follow the drawing.
- **Touchpad:** pinch zooms, and two fingers up or down zoom too. A browser can't reliably tell a touchpad from a mouse wheel, so panning is on the arrow keys. Try this on the real laptop.

**Free letters** are `P` and `V`. `M` is Measure (measuring tape) and `J` is Dimension. Suggested: `P` ceiling (plafon), `V` foundation. A letter for a tool can be the same as one that only works while an action runs, such as `F` and `V`.

**To test on the real computer:** `Ctrl+N` works only in the installed app. `Ctrl+M` may mute the tab in Edge.

## 7. Every command and its place

"Top dock" holds the tools, "bottom dock" the view settings. "Panel" is the settings panel. "Palette" is the small palette on the element.

| Command | Place | Shortcut |
|---|---|---|
| `select.pick` | Canvas click; top dock, Select | |
| `select.box` | Two clicks on empty canvas; kind filter in panel tabs | |
| `select.find` | Top dock, Select group; opens in the panel | `Ctrl+F` |
| `select.clear` | Top dock, Done; click empty canvas | `Esc` |
| `edit.settings` | Panel | `Ctrl+T`, `Enter` |
| `edit.move` | Top dock | `Ctrl+D`; keep original `Ctrl+Shift+D` |
| `edit.rotate` | Top dock | `Ctrl+E`; keep original `Ctrl+Shift+E` |
| `edit.mirror` | Top dock | `Ctrl+M`; keep original `Ctrl+Shift+M` |
| `edit.multiply` | Top dock | `Ctrl+U` |
| `edit.stretch` | Handle; top dock | `Ctrl+H` |
| `edit.split` | Top dock; palette | `Ctrl+K` |
| `edit.trim` | Top dock | `Ctrl+J` |
| `edit.offset` | Top dock; palette | `Ctrl+I` |
| `edit.addCorner` | Top dock, Corners; palette | |
| `edit.removeCorner` | Palette on a corner | |
| `edit.roundCorner` | Top dock, Corners; palette | |
| `edit.chamferCorner` | Top dock, Corners; palette | |
| `edit.curveEdge` | Top dock, Edge change; palette | |
| `edit.heightChange` | Top dock, Edge change; palette; panel, Shape; in 3D a wall's corner with `V` | |
| `edit.pointHeight` | In 3D a node with `V` | |
| `edit.verticalEdge` | Top dock, Edge change; panel, Shape | |
| `edit.pickUp` | Top dock, Pipette | `Alt+click` |
| `edit.apply` | Top dock, Syringe (with Size, Material, Look, Layer switches) | `Ctrl+Alt+click` |
| `edit.delete` | Top dock | `Delete` |
| `group.make` | Top dock, Group | `Ctrl+G` |
| `group.release` | Top dock, Ungroup | `Ctrl+Shift+G` |
| `group.suspend` | Bottom dock, beside the magnet | `Alt+G` |
| `edit.undo` | Top left | `Ctrl+Z` |
| `edit.redo` | Top left | `Ctrl+Y` |
| `wall.draw` | Top dock, Wall | `W` |
| `wall.setReference` | Panel, Position | |
| `wall.reverse` | Palette | `Space` |
| `wall.endFinish` | Panel, Build-up; palette on an end | |
| `wall.jointOverride` | Palette on an end | |
| `grid.draw` | Top dock, Grid | `G` |
| `grid.rename` | Panel, Info; second click on a bubble | |
| `grid.spacing` | Panel, Shape; second click on the figure between axes | |
| `door.place` | Top dock, Door | `D` |
| `door.flip` | Flip handle; palette; panel, Position | `Space` |
| `window.place` | Top dock, Window | `N` |
| `window.flip` | Flip handle; palette; panel, Position | `Space` |
| `window.setPanel` | Panel, Build-up: small drawn elevation, click a division | |
| `host.holdFrom` | Panel, Position; palette | |
| `opening.draw` | Top dock, Window group | `O` |
| `opening.depth` | Panel, Shape | |
| `column.place` | Top dock, Column | `C` |
| `column.anchor` | Panel, Position: nine-point picker | |
| `slab.draw` | Top dock, Slab | `S` |
| `slab.hole` | Palette inside the slab | |
| `slab.attachEdge` | Palette on an edge | |
| `slab.patternOrigin` | Palette inside the slab | |
| `zone.place` | Top dock, Zone | `Z` |
| `zone.update` | Palette; panel, Shape | |
| `zone.boundaryMode` | Panel, Shape | |
| `zone.separator` | Palette inside the zone; Zone drawing methods | |
| `beam.draw` | Top dock, Column group | `B` |
| `beam.endLevel` | Panel, Position | |
| `stair.draw` | Top dock, Stair | `T` |
| `stair.split` | Palette on the turn; panel, Shape | |
| `stair.turn` | Palette on the turn; panel, Shape | |
| `stair.fit` | Panel, Shape | |
| `railing.draw` | Top dock, Stair group | `H` |
| `railing.post` | Handle and palette on a post | |
| `roof.draw` | Top dock, Slab group | `R` |
| `roof.edge` | Palette on an edge; panel, Shape | |
| `roof.hole` | Palette inside the roof | |
| `roof.trimWall` | Panel of the wall, Position | |
| `curtainwall.draw` | Top dock, Wall group | `U` |
| `curtainwall.gridLine` | Handle and palette on a grid line | |
| `curtainwall.panel` | Palette on a panel | |
| `plant.place` | Top dock, Plant | |
| `object.place` | Top dock, Object; blocks as pictures in the panel | `I` |
| `object.swap` | Palette; panel, Shape | |
| `measure` | Top dock, Measure | `M` |
| `dimension.draw` | Top dock, Dimension | `J` |
| `dimension.editPoints` | Palette on the chain | |
| `level.place` | Top dock, Dimension group | `E` |
| `text.place` | Top dock, Text | `X` |
| `label.place` | Top dock, Text group | `A` |
| `line.draw` | Top dock, Text group | `L` |
| `fill.draw` | Top dock, Text group | `F` |
| `section.draw` | Top dock, Section | `K` |
| `elevation.draw` | Top dock, Section group | `Y` |
| `sheet.new` | Sheets view, panel | |
| `sheet.placeView` | Open sheet, panel: list of views, then click | |
| `sheet.reorder` | Sheets view, panel | |
| `publish.pdf` | Project menu; Sheets view, panel | `Ctrl+P` |
| `schedule.show` | Bottom dock, story and view, Schedules | |
| `schedule.rab` | Bottom dock, story and view, Schedules | |
| `schedule.rebar` | Bottom dock, story and view, Schedules | |
| `view.plan` | Bottom dock, 2D | `F2` |
| `view.zoom` | Mouse wheel and middle button | `Home` fits |
| `view.guide` | Bottom dock, guide lines | `Shift+G` |
| `view.snap` | Bottom dock, magnet | `Q` |
| `view.3d` | Bottom dock, 3D | `F3` (`Shift+F3` straight below) |
| `view.iso` | Bottom dock, Iso; again for the next corner | `F4` (`Shift+F4` from below) |
| `view.style` | Bottom dock, drawing style | |
| `view.story` | Bottom dock, story and view; trace switch in the same list | `PageUp`, `PageDown`; trace `Alt+F2` |
| `view.section` | Bottom dock, story and view; second click on a section line | |
| `layer.set` | Bottom dock, layers | `Ctrl+L` |
| `layer.combination` | Bottom dock, layers | |
| `story.edit` | Bottom dock, story and view, Edit stories; opens in the panel | |
| `library.material` | Library in the panel; from a composite's skin | |
| `library.composite` | Library; composite picker, Edit | |
| `library.profile` | Library; profile picker, Edit | |
| `library.favorite` | Star in the panel title | |
| `library.style` | Library | |
| `library.titleBlock` | Library; panel of an open sheet | |
| `library.block` | Library | |
| `file.new` | Project menu | `Ctrl+N` |
| `file.open` | Project menu | `Ctrl+O` |
| `file.save` | Automatic | `Ctrl+S` |
| `file.restore` | Project menu, Earlier versions; save state | |
| `file.underlay` | Project menu | |
| `file.exportDxf` | Project menu | |
| `file.exportIfc` | Project menu | |
| `settings.open` | Gear, bottom right | `Ctrl+,` |
| `settings.set` | Settings panel; docks also by their handles | |
| `ai.ask` | Top dock, last button; a text line opens under it | `Ctrl+/` |
| `ai.newElement` | Same text line; the result joins the group "Mine" | |

Scale is in the bottom dock.

The Library opens in the settings panel with `Ctrl+B`. There is never a second panel.

The docks collapse with `Ctrl+↑` (top) and `Ctrl+↓` (bottom).

Sheets is `F6`. It was `F4`, which now belongs to Isometric. `F5` stays free because it reloads the page. While a sheet is open, building tools are greyed and text, line, fill and dimension stay usable.

## 8. Icons

### Drawing rules
- 24 grid, shown at 20 px (16 px in menus and small controls). At least 1.5 empty at each edge.
- Three line weights in grid units: **2.0** for cut or main parts, **1.7** for commands, **1.25** for seen parts and hatch.
- Small cut parts, under 6 units, are solid. This is how plans treat small columns.
- Round caps and joins. Corners of building parts stay sharp, corners of interface things are 1 to 2 units.
- One colour, taken from the text. No greys, no second colour.
- Plan view first. Use a section or elevation only when the plan says nothing (railing, roof, curtain wall).
- Test: cover the name. If an architect can't name it at 20 px, redraw it.

**A change from the research:** it suggested Tabler's own wall, door, stair, ruler, tag, copy and scissors. Tabler's brick wall and door leaf don't look like a plan, and mixing the two languages was part of what made the old dock unclear. So all building and drawing tools are drawn by hand, and Tabler supplies the general commands.

"By hand" icons are already drawn in `ui-mock.html`, as `<symbol>` with the name shown. Copy them from there.

### Drawing tools

| Tool | Icon | Picture |
|---|---|---|
| Select | Tabler `pointer` | |
| Find and select | Tabler `search` | |
| Wall | by hand, `wall` | L corner in plan, heavy outline, light hatch |
| Curtain wall | by hand, `curtain` | Elevation: frame, two mullions, one transom, glass ticks |
| Door | by hand, `door` | Plan: two solid jambs, open leaf, light swing arc |
| Window | by hand, `window` | Plan: two solid wall ends, three thin lines between |
| Opening | by hand, `opening` | Plan: two solid wall ends, a light cross between |
| Column | by hand, `column` | Solid square on two light axes |
| Beam | by hand, `beam` | Two solid columns, dashed double line between |
| Grid | by hand, `grid` | Two axes with bubbles |
| Slab | by hand, `slab` | Thin plate seen from above at an angle |
| Roof | by hand, `roof` | Heavy pitched roof with thickness on light walls |
| Stair | by hand, `stair` | Plan flight with treads and arrow |
| Railing | by hand, `railing` | Elevation: heavy rail and posts, light balusters |
| Gate | by hand, `gate` | Plan: thin fence lines, two solid posts, open leaf, light swing arc |
| Zone | by hand, `zone` | Room outline with a gap, two lines of text inside (toggleable plan & section labels) |
| Object | Tabler `armchair` | |
| Plant | by hand, `plant` | Plan: loose crown outline, light branches, solid trunk |
| Dimension | by hand, `dim` | Dimension line with two slashes |
| Level mark | by hand, `level` | Half-solid triangle on a level line |
| Text | Tabler `typography` | |
| Label | by hand, `label` | Leader with dot and text line |
| Line | by hand, `line` | Slanted line with open end points |
| Fill | by hand, `fill` | Square with light hatch |
| Section | by hand, `section` | Cut line with two arrows |
| Elevation | by hand, `elevation` | Circle with solid pointer |
| Four elevations | by hand, `elevations4` | Square surrounded by four inward pointers |
| Ceiling, later | by hand | Dashed room outline with panel grid |
| Foundation, later | by hand | Section: stepped footing under a wall |
| Rebar, later | by hand | Square stirrup with four solid dots |

### Modify tools

| Tool | Icon | Picture |
|---|---|---|
| Move | Tabler `arrows-move` | |
| Rotate | Tabler `rotate-clockwise` | |
| Mirror | Tabler `flip-vertical` | Axis dashed |
| Multiply | by hand, `multiply` | One solid shape, two outlined copies, arrow |
| Stretch | by hand, `stretch` | Edge handle with arrow |
| Split | by hand, `split` | Wall piece cut by a slanted line |
| Trim / extend | by hand, `trim` | Line reaching a heavy boundary |
| Offset | by hand, `offset` | Heavy curve with a light parallel |
| Corners | by hand, `corner` | Rounded corner with its old point |
| Edge change | by hand, `edge` | Edge pulled into a curve by its middle |
| Slope top | by hand, `slope` | Wall face with sloped top |
| Group | by hand, `group` | Two shapes in one dashed frame |
| Ungroup | by hand, `ungroup` | Two shapes with a light line between |
| Pick up | Tabler `color-picker` | |
| Apply | Tabler `brush` | |
| Delete | Tabler `trash` | |
| Ask AI, later | by hand | Text caret inside a selection corner. No sparkles |

### Views, files and small controls

| Item | Icon |
|---|---|
| Undo, redo | Tabler `arrow-back-up`, `arrow-forward-up` |
| Show, hide, lock, unlock | Tabler `eye`, `eye-off`, `lock`, `lock-open` |
| Favorite | Tabler `star` |
| Open a list, open a group | Tabler `chevron-down`, `chevron-right` |
| Drawing methods: single, chain, rectangle, curved, on picked lines | by hand: `seg1`, `chain`, `rectm`, `arcm`, `onlines` |
| Mode icons: beam between columns, polygon, in a room, cut a hole, column single/crossings, grid single/set, opening place/one click/row, stair straight/L/U/four points, dimension chain/change points, multiply row/grid/around, split point/line/crossings, trim one end/clean corner, straighten edge, slope step/level | by hand: `beamcols`, `poly`, `inroom`, `cuthole`, `col1`, `colgrid`, `grid1`, `gridset`, `openplace`, `open1`, `openrow`, `stair1`, `stairl`, `stairu`, `stairu4`, `dimchain`, `dimpts`, `mulrow`, `mulgrid`, `mularound`, `splitpt`, `splitln`, `splitx`, `trim1`, `trimcorner`, `estraight`, `hstep`, `hlevel` |
| Reference line choices | by hand: wall strip with a blue line at each position |
| Flip | by hand, `flip` |
| Joint: runs through, do not join, reset; end finish | by hand, not drawn yet |
| Attach edge, add hole, pattern start, separator, chamfer | by hand, not drawn yet |
| Layers | Tabler `stack-2` |
| Snap | Tabler `magnet` |
| Suspend groups | by hand, `suspend`: dashed frame with a pause sign |
| Drawing style | by hand, `style`: square, half solid and half hatched |
| To layout | by hand, `tolayout`: landscape sheet with title strip and arrow entering from left |
| Guide lines | by hand, `guide`: ruler with a dashed line below |
| More | Tabler `dots` |
| Settings | Tabler `settings`, 18 px, thin and grey |
| Close | Tabler `x` |
| 2D, 3D, Iso | Words only. Three cube icons look too much alike |
| Collapse, expand | Tabler `chevron-up`, `chevron-down`, at 12 px |
| Rows in the project, view, layer, style and library lists | Words only |

## 9. Checked, and not checked

**Checked** in Chrome and Edge 159, with real mouse and key events: zoom, pan, fit, select, add with `Shift`, draw walls by clicking and by typing, undo, all three views, turning, every setting, and that the settings are remembered.

**Checked for overlap** from 1440 x 900 down to 620 x 480: seven states, docks open and collapsed, in 2D and 3D or Isometric, panel left and right, compact and normal, and every list opened. No script errors and no internet requests.

**Not checked**
- Speed. The mock is SVG with a small painter; the app draws on Canvas and has its own 3D.
- 3D on a real graphics card. The screenshots came from a browser that draws without one.
- A real touchpad and a real mouse wheel.
- Line weights on paper. A 100 core at 1:50 is only 2 mm wide, so a 0.50 line on each side may look heavy. Compare 0.50 with 0.35 on the first printed sheet.
- Icons for the palette marked "not drawn yet".
- Panel designs for stair and roof, the two longest. They follow the same five groups and need a trial when they're built.

**What the mock doesn't do**
- Only the Wall tool draws, in straight chains. Other tools show their panel. Modify tools, palettes and lists mostly show how things look; Delete works on walls I drew.
- Typed numbers are remembered but don't change the house. One exception shows the warning: select door P3 and make it wider than 970.
- Walls I drew join simply. They don't cut the older walls, and room areas stay the same.

## 10. Drawing looks (T51)

One unified Look picker and editor (`ui/look.tsx`) is used at the bottom dock style button, in Navigator saved view settings, and in the layout frame panel. Each card renders a small live SVG preview using the real hidden-line, shadow, fade, tone, cut, and colour code on a small building corner (`draw/look-preview.ts`).

Beside the three classic styles (`DED hitam-putih`, `Presentasi`, `Sketsa`), five ready-made looks ship out of the box: `Garis`, `Garis dan nada`, `Potongan merah`, `Dua warna`, and `Hitam`. Users can edit Distance, Tone, Shadow, Cut, and Colour (including `"only these"` from the current selection) and save custom looks into the project via `style.save` / `style.delete`.
