# Tool trees

For [Personal Web BIM](../personal-web-bim-pitch.md), following [essential-bim-tools.md](../essential-bim-tools.md). Version 1, 28 December 2026.

**How to read this**

- `[1]` to `[7]` is the build step.
- Sizes are in mm, angles in degrees.
- `(check)` means the default is a working guess. Confirm it before it is built in.
- `S:Name` points to a shared tree in section 2. It is written once and used everywhere.
- "Story level" means finished floor level.

---

## 1. The whole app on one page

```text
Personal Web BIM
├── Select
│   ├── Pick (click) [1]
│   ├── Box select (click, click) [1]
│   ├── Find and select [1]
│   └── Pick up / apply settings [1]
├── Build
│   ├── Wall [1]
│   ├── Grid [2]
│   ├── Column [2]
│   ├── Slab [2]
│   ├── Beam [4]
│   ├── Stair [4]
│   ├── Railing [4]
│   ├── Roof [4]
│   ├── Curtain wall [6]
│   └── Object: place a block [3], all settings [6]
├── Openings
│   ├── Door [2]
│   ├── Window [2]
│   └── Opening [2]
├── Space
│   └── Zone [2]
├── Document
│   ├── Dimension [3]
│   ├── Level mark [3]
│   ├── Text [3]
│   ├── Label [3]
│   ├── Line [3]
│   ├── Fill [3]
│   ├── Sheet [3]
│   ├── Publish PDF [3]
│   ├── Schedules: door, window, room [3]
│   ├── Section [4]
│   ├── Elevation [4]
│   └── Schedules: RAB, rebar [6]
├── Modify
│   ├── Settings [1]
│   ├── Move [1]
│   ├── Rotate [1]
│   ├── Mirror [1]
│   ├── Multiply [1]
│   ├── Stretch [1]
│   ├── Split [1]
│   ├── Trim / extend [1]
│   ├── Offset [1]
│   ├── Corners [1]
│   ├── Edge change in plan and height [1]
│   ├── Delete [1]
│   ├── Undo / redo [1]
│   ├── Change type everywhere [1]
│   ├── Ask AI, preview, accept [5]
│   └── Vertical edge change [6]
├── View
│   ├── Plan [1]
│   ├── Zoom and pan [1]
│   ├── Layers [1]
│   ├── Layer combinations [1]
│   ├── Snap and guide lines [1]
│   ├── Background grid: a drawing aid, not the Grid tool [1]
│   ├── 3D and isometric views, simple, walls only [1], each new element as it arrives
│   ├── Drawing style switch [3]
│   ├── Stories [4]
│   └── Section and elevation views [4]
├── Library
│   ├── Building materials [1]
│   ├── Composites [1]
│   ├── Favorites [1]
│   ├── Profiles [2]
│   ├── Drawing styles [3]
│   ├── Title block [3]
│   ├── Add an element by AI request [5]
│   └── Blocks: basic set [3], own blocks [6]
├── Settings [1]
│   ├── Workspace: open docks, panel side, interface size
│   ├── Theme: light, dark, follow the computer
│   ├── Units: mm, cm or m; decimals (typing and reading only, the file stays in mm)
│   ├── Background grid: off, dots or lines; spacing; strength; snap
│   └── 3D: sky, ground, shadows
└── File
    ├── New project [1]
    ├── Open [1]
    ├── Save (automatic, computer then Google Drive) [1]
    ├── Backups and two-version choice [1]
    ├── Open from Drive: underlay scan, photo, PDF [3]
    └── Export DXF, IFC [7]

Later, each as its own tool: Ceiling (plafon), Foundation, Rebar
```

---

## 2. Shared trees

These work the same on every element. An element tree never repeats them.

### S:Selection

```text
Selection
├── Nothing selected
│   ├── Click an element: select it [1]
│   ├── Click empty canvas, move, click again: box
│   │   ├── Drawn left to right: only what is fully inside [1]
│   │   └── Drawn right to left: everything it touches [1]
│   └── Tab while hovering: step through overlapping elements [1]
├── Something selected
│   ├── Everything else is locked against misclicks [1]
│   ├── Shift+click: add or remove an element [1]
│   ├── Click a handle (end, corner, edge middle): stretch it [1]
│   ├── Click the selected body or edge: small palette of what can be done there [1]
│   ├── Click empty canvas or Esc: deselect [1]
│   └── Settings panel appears [1]
├── Find and select [1]
│   ├── By element, type, composite, thickness, layer, story, ID
│   └── Add to selection or replace it
└── Box select with filter: only walls, only doors, and so on [1]
```

### S:Modify

Every tool works as: select, choose tool, click. `Esc` steps back one click. One finished action is one undo step. "Keep original" is an option, so there is no separate copy tool.

```text
Modify
├── Settings  (Ctrl+T, or Enter) [1]
│   ├── Clicks: select > Enter > change value
│   └── Options: one element or many; mixed values shown as "various"
├── Move  (Ctrl+D) [1]
│   ├── Clicks: from point > to point (or type distance, Tab, angle)
│   └── Options: keep original
├── Rotate  (Ctrl+E) [1]
│   ├── Clicks: centre > start direction > end direction (or type angle)
│   └── Options: keep original
├── Mirror  (Ctrl+M) [1]
│   ├── Clicks: first point of mirror line > second point
│   └── Options: keep original
├── Multiply  (Ctrl+U) [1]
│   ├── Clicks: from point > spacing point (or type spacing) > type number > Enter
│   └── Options: in a row, in a grid, around a centre; spacing each or total
├── Stretch [1]
│   ├── Clicks: handle > new place (or type distance)
│   └── Options: keep connected neighbours attached (on)
├── Split [1]
│   ├── Clicks: split tool > point on element, or two points of a cut line > Enter
│   └── Options: at a point; along a line; at every crossing
├── Trim / extend [1]
│   ├── Clicks: target element or line > the end or piece to shorten or lengthen
│   └── Options: one end; both elements to form a clean corner
├── Offset [1]
│   ├── Clicks: element or edge > side and distance (or type it)
│   └── Options: parallel copy; push one edge in or out; all edges
├── Corners [1]
│   ├── Add: edge > place of new corner
│   ├── Remove: corner > Delete
│   ├── Round: corner > type radius
│   └── Chamfer: corner > type distance
├── Edge change in plan [1]
│   ├── Curve: edge > point on the curve (or type radius)
│   └── Straighten: edge > remove curve
├── Edge change in height [1, used fully from 4]
│   ├── Slope: top or bottom edge > type the two heights
│   ├── Step: edge > step point > type height
│   ├── Follow roof: edge > roof
│   └── Remove change: the normal element comes back
├── Vertical edge change: round, chamfer, taper [6]
├── Pick up  (Alt+click) [1]
│   └── Takes all settings; the next element of that kind uses them
├── Apply  (Ctrl+Alt+click) [1]
│   └── Puts picked settings on the clicked element
├── Find and select  (Ctrl+F) [1]   see S:Selection
├── Change type everywhere [1]
│   ├── Clicks: Library > composite or profile > edit > preview > accept
│   └── Every element using it updates
├── Delete  (Delete key) [1]
└── Undo / redo  (Ctrl+Z / Ctrl+Y) [1]
```

What each tool does on each base shape:

```text
Tool          Path (wall)          Area (slab)          Point (column)     Hole (door)
Move          whole path           whole area           the point          along wall, or to another wall
Rotate        about centre         about centre         about centre       none (follows host)
Mirror        path                 area                 object             flips hinge or side
Multiply      yes                  yes                  yes                along host
Stretch       end or middle        corner or edge       size handle        jamb (width)
Split         into two paths       into two areas       none               none
Trim/extend   end                  edge to a line       none               none
Offset        parallel copy        edge in or out       none               none
Corners       bend the path        add/round/chamfer    on profile         none
Edge change   plan and height      plan and height      height             shape of head
```

"None" means the button is greyed out, never hidden or different.

Base shapes used here: Grid is a path with no thickness. Stair is a path with a thickness (walking path plus width).

### S:Tracker

```text
Tracker (small box beside the cursor)
├── Shows: length, angle [1]
├── Also shows where useful: X and Y, radius, height, width [1]
├── Type a number to fix a value, Tab for the next, Enter to place [1]
├── Simple sums accepted: 3000/2, 1200+150 [1]
├── Angle measured from: horizontal, or from the last segment [1]
├── Relative origin: click a known point, then type the distance from it [1]
└── In the unit chosen in Settings (the file always stays in millimetres)
```

### S:Snapping

```text
Snapping
├── Points: end, corner, midpoint, crossing, centre [1]
├── Lines: edge, face, reference line, grid axis [1]
├── Directions: horizontal, vertical, 45, parallel, perpendicular [1]
├── Guide lines: click a ruler, click to place; remove all [1]
├── Shift: lock the current direction [1]
├── Priority when several are close: point > crossing > line > direction [1]
├── Marker and name shown before clicking [1]
└── Snap to underlay lines [Later]
```

### S:Layers

```text
Layers
├── Layer
│   ├── Name, show or hide, lock [1]
│   └── Every new element goes to its default layer automatically [1]
├── Default layers [1]
│   ├── Grid, Dinding, Kolom, Balok, Pelat
│   ├── Pintu-Jendela, Lubang, Ruang, Tangga, Railing
│   ├── Atap, Curtain wall, Furnitur, Lanskap
│   └── Dimensi, Teks, Arsiran dan garis, Underlay
└── Layer combinations [1]
    ├── Denah arsitektur
    ├── Denah struktur
    ├── Denah atap
    ├── Potongan dan tampak
    └── Save current as new, update, rename, delete
```

Doors, windows and openings stay with their wall: hiding the wall hides them.

### S:Stories

```text
Stories
├── One story exists from the start [1]
├── Story list [4]
│   ├── Add above or below, rename, reorder, delete
│   ├── Level and floor-to-floor height (3500) (check)
│   └── Defaults: Lantai 1, Lantai 2, Atap
├── Every element has a home story [1]
├── Base: offset from home story (0) [1]
├── Top: fixed height [1]
├── Top: linked to story above, with offset [4]
├── Change a floor height: everything linked follows [4]
├── Switch story: list or shortcut (`Ctrl+PageUp`, `Ctrl+PageDown`) [4]
├── Move to storey (`edit.moveToStory`) and copy to storeys (`edit.copyToStories`) [4]
├── Storey types: `foundation` (Pondasi), `floor` (Lantai), `mezzanine`, `roof` (Atap), each with own cut, trace, and usual layer combination [4]
└── Show the story below or above as a faint trace (`Alt+F2`) [4]
```

### S:Composites

```text
Composite (layers across a wall, slab or roof)
├── Name
├── Skins, in order [1]
│   ├── Building material
│   ├── Thickness
│   └── Role: core, finish, other
├── Total thickness (calculated) [1]
├── Line between skins: pen [1]
├── Used for: wall, slab, roof [1]
├── Duplicate, edit, delete (ask for a replacement if used) [1]
└── Starting set
    ├── Dinding bata ringan 100, plester-aci 15 both sides = 130 (check)
    ├── Dinding bata ringan 150, plester-aci 15 both sides = 180 (check)
    ├── Dinding bata merah 1/2 bata, plester-aci = 150 (check)
    ├── Dinding beton 200 (check)
    ├── Partisi gypsum 100 (check)
    ├── Lantai keramik 10 + spesi 30 + pelat beton 120 (check)
    └── Atap genteng, see Roof
```

### S:Profiles

```text
Profile (cross-section shape for column, beam, railing, kusen, mullion)
├── Rectangle: width, depth [2]
├── Circle: diameter [2]
├── Steel WF, hollow, pipe: size table [4]
├── Drawn shape: click corners, set anchor point [6]
├── Materials per part [2]
└── Duplicate, edit, delete (ask for a replacement if used) [2]
```

### S:Materials

```text
Building material
├── Name [1]
├── Priority number: the higher one runs through at a joint [1]
├── Cut hatch and its pen [1]
├── Surface colour (plan, elevation, 3D) [1]
├── Density, for weight [6]
├── Price per m3 or m2, for RAB [6]
└── Starting priorities, high to low (check)
    ├── Beton bertulang   900
    ├── Baja              850
    ├── Kayu struktur     700
    ├── Batu kali         600
    ├── Bata merah        500
    ├── Bata ringan       480
    ├── Gypsum            300
    ├── Spesi / mortar    200
    ├── Plester-aci       150
    └── Keramik, cat      100
```

### S:Styles

```text
Drawing styles
├── Three starting styles [3]
│   ├── DED hitam-putih (the default)
│   ├── Presentasi
│   └── Sketsa
├── Each style sets
│   ├── Line weights: cut 0.35, edge 0.18, surface and hatch 0.09
│   ├── Poche: solid or hatched
│   ├── Colours
│   ├── Text face and sizes: 2.0, 2.5, 3.5 on paper (check)
│   ├── Symbol looks: door, window, stair, level mark
│   └── Plan shadows on or off
├── Scale dependence: less detail at 1:100 and smaller, full at 1:50 and larger (check) [3]
├── Scales: 1:20, 1:50, 1:100 (default), 1:200 [3]
└── Switching style changes the whole drawing at once [3]
```

Step 1 needs one plain version of DED hitam-putih to draw walls on screen.

### S:Info

Every element has these under Settings > Info:

```text
Info
├── Element ID, automatic, editable (W-001, K-001 ...)
├── Layer
├── Home story
├── Favorite: save these settings under a name, load them again
└── Note
```

---

## 3. Elements

### Grid

```text
Grid
├── Base shape
│   └── Path with no thickness
├── Ways to draw it
│   ├── One axis: click start, click end [2]
│   ├── Set of axes: type spacings (3000, 3000, 4000) both ways, click origin [2]
│   └── Curved axis [Later]
├── Settings
│   ├── Position: origin, angle (0)
│   ├── Shape: length past the building 1500 (check); spacing 3000 (check)
│   ├── Build-up: none
│   ├── Look: line type dash-dot, bubble 8 on paper (check), bubbles at one or both ends (both)
│   └── Info: S:Info; axis name (1, 2, 3 across; A, B, C down)
├── Own edits
│   ├── Rename an axis; renumber the rest
│   └── Change one spacing, moving the axes beyond it or only this one
├── Connects to
│   ├── Columns placed on a crossing
│   └── Dimensions
├── Updates by itself
│   └── Attached columns and dimensions follow a moved axis
├── Plan look
│   └── Thin dash-dot line with bubble; shown on all stories
├── Section and elevation look
│   └── Vertical lines with bubbles where the cut crosses axes [4]
├── Quantities
│   └── none
└── Later
    └── Angled and radial grid sets
```

### Wall

```text
Wall
├── Base shape
│   └── Path with a thickness
├── Ways to draw it
│   ├── Single segment: click start, click end [1]
│   ├── Chain: keep clicking, Enter or click first point to finish [1]
│   ├── Rectangle: two opposite corners [1]
│   ├── Curved: start, end, a point on the curve [1]
│   ├── On picked lines or grid axes [2]
│   └── All preview with true thickness and skins before placing
├── Settings
│   ├── Position
│   │   ├── Reference line: outside face (default), centre, inside face, core face
│   │   ├── Flip side
│   │   ├── Offset from reference line (0)
│   │   ├── Base offset (0)
│   │   └── Top: height 3500 (check); from Step 4, linked to story above (offset 0)
│   ├── Shape
│   │   ├── Straight or curved
│   │   ├── Slant angle (0)
│   │   └── Top and bottom edge changes: see S:Modify
│   ├── Build-up
│   │   ├── Composite (bata ringan 100, finished 130) (check), or one material with thickness
│   │   ├── Role: exterior, interior, partition (interior)
│   │   └── Free end finish: plaster wraps (default), stops flush, bare core (check)
│   ├── Look
│   │   ├── Cut pen and hatch (from material and style)
│   │   ├── Surface each face (from material)
│   │   └── Line above and below cut (on)
│   └── Info: S:Info
├── Own edits
│   ├── Reference on another side: the line stays, the wall moves [1]
│   ├── Move only the reference line, the wall stays (command) [1]
│   ├── Reverse direction (swaps outside and inside) [1]
│   ├── Free end finish, per end [1]
│   └── Joint override, per end: which wall runs through; do not join [1]
├── Connects to
│   ├── Walls (see Wall joints below)
│   ├── Columns
│   ├── Doors, windows, openings it hosts
│   ├── Slab edges, zone boundaries
│   ├── Beams, roofs
│   └── Dimensions and labels
├── Updates by itself
│   ├── Joints
│   ├── Hosted doors and windows keep their held distance
│   ├── Zone areas, dimensions, quantities
│   └── Height follows story or roof
├── Plan look
│   ├── Heavy outline, core poche or hatch, skin lines
│   ├── Plaster lines shown at 1:50, merged into the outline at 1:100 (check)
│   └── Low walls below cut height (1100) (check) drawn with edge pen, no poche
├── Section and elevation look
│   ├── Cut: heavy outline, skins and hatches
│   └── Beyond: edge pen, openings and visible joint lines only
├── Quantities
│   ├── Length, height
│   ├── Area of each face, gross and less openings
│   ├── Volume and area per skin
│   └── Block or brick count, mortar, plaster [6]
└── Later
    ├── Kolom praktis and ring balok added automatically [5, by AI]
    ├── Vertical edge round, chamfer, taper [6]
    ├── Tali air and wall profiles (lis)
    ├── Free-profile walls (retaining wall shape)
    └── Skirting and wall tiles to a height
```

#### Wall joints

Joints are worked out from the walls every time they are drawn. They are never saved. Only your own overrides are saved.

```text
Wall joints
├── When walls join [1]
│   ├── Reference line ends meet: corner
│   ├── One end lands on the side of another wall: T
│   ├── Two walls cross: X
│   └── Walls on hidden layers or other stories do not join
├── Priority rule: skin by skin [1]
│   ├── Higher material priority runs through; lower stops against it
│   ├── Same material: they merge, no line between
│   ├── Core meets core; finish never cuts through a core
│   └── Equal priority, different material: thicker wall runs through (check)
├── L corner (90) [1]
│   ├── Same composite: mitred skins, all faces continuous
│   ├── Plaster wraps the outside corner, meets at the inside corner
│   └── Different composites: cores join by priority, plaster follows the faces
├── T joint [1]
│   ├── Through wall's core stays unbroken
│   ├── Branch core stops at the through core if priority allows it to reach
│   ├── Through wall's plaster on that side is interrupted where cores touch
│   └── If the branch material is higher than the through wall, the branch cuts in
├── X joint [1]
│   ├── Higher priority wall runs through; the other stops on both sides
│   └── Same material: merged into one cross
├── Angled corners [1]
│   ├── Any angle: mitre along the half angle
│   ├── Very sharp (under 15) (check): tip cut square instead of a long spike
│   └── Three or more walls at one point: priority order, then thickness
├── Different thicknesses [1]
│   ├── Outer faces stay where each wall's reference line puts them
│   ├── Thinner wall stops against thicker
│   └── Straight continuation: small step shown, plaster returns on it
├── Different heights [1]
│   ├── Joined only over the height both walls share
│   └── Above that, the taller wall shows its own finished end
├── Wall end finishes [1]
│   ├── Plaster wraps the end
│   ├── Skins stop flush
│   ├── Bare core (where something else will cover it)
│   └── Set per end, default from the wall setting
├── Column inside a wall [2]
│   ├── Column material higher: wall skins stop at the column faces
│   ├── Column smaller than wall (kolom praktis): hidden, plaster runs past (check)
│   ├── Column thicker than wall: column sticks out, plaster wraps it
│   ├── Option per column: wrap with the wall's plaster (on)
│   └── Wall quantity excludes the column volume
├── Fixing a joint by hand [1]
│   ├── Click a wall end: choose which wall runs through
│   ├── Do not join this end
│   └── Reset to automatic
└── Later
    ├── Sloped and stepped tops meeting at a joint [4]
    ├── Curved wall meeting curved wall on a shallow angle
    └── Expansion gap / delatasi
```

### Door

```text
Door
├── Base shape
│   └── Hole in a host (wall)
├── Ways to draw it
│   ├── Click on a wall: preview follows; side of cursor sets swing side [2]
│   ├── Type distance from either wall end, Tab, then click to set hinge [2]
│   └── Place several along a wall at equal spacing: use Multiply [2]
├── Settings
│   ├── Position
│   │   ├── Held from: nearer end (default), start end, far end, or centre of wall
│   │   ├── Distance, measured to the kusen edge from the face of the meeting wall (check)
│   │   ├── Kusen position in wall depth: flush inside face (default), centre,
│   │   │   flush outside face, or typed offset (check)
│   │   ├── Hinge: left or right
│   │   ├── Swing: into which side; swing angle (90)
│   │   └── Sill (threshold) level (0)
│   ├── Shape
│   │   ├── Width, outside of kusen (900; kamar 800, KM 700) (check)
│   │   ├── Height, outside of kusen (2100) (check)
│   │   ├── Measure by: kusen outer (default), clear opening, rough opening
│   │   ├── Head: flat (default); arched [Later]
│   │   └── Fanlight above (bouvenlicht): off, height 400 (check)
│   ├── Build-up
│   │   ├── Kusen: material aluminium or kayu; profile 100 x 45 aluminium,
│   │   │   120 x 60 kayu (check)
│   │   ├── Panel type
│   │   │   ├── Single swing [2]
│   │   │   ├── Double swing, equal or unequal [2]
│   │   │   ├── Sliding, on wall or into wall [2]
│   │   │   ├── Folding [2]
│   │   │   └── Opening with kusen only [2]
│   │   ├── Panel: flush, panelled, glazed, louvred (krepyak); thickness 40 (check)
│   │   ├── Glass 5 (check)
│   │   ├── Reveal: plaster return on each face (on), return depth from kusen position
│   │   ├── Threshold step: none (default), 20 for wet rooms (check)
│   │   └── Balok latei: on, bearing 150 each side (check)
│   ├── Look
│   │   ├── Plan swing: arc (default), straight line, angle shown 90
│   │   ├── Pens for kusen, panel, swing
│   │   └── Marker on plan with type mark (on)
│   └── Info: S:Info; type mark (P1, P2 ...) (check); hardware note
├── Own edits
│   ├── Flip hinge (click the flip handle) [2]
│   ├── Flip swing side [2]
│   └── Change which end holds the distance [2]
├── Connects to
│   ├── Its wall (cannot exist without it)
│   ├── Zones on both sides
│   └── Dimensions
├── Updates by itself
│   ├── Hole follows wall moves and composite changes
│   ├── Held distance kept when the wall is stretched
│   ├── Turns red if the wall becomes too short or two holes overlap
│   ├── Wall split: stays on the piece holding its centre; a split through it is refused
│   ├── Wall deleted: deleted with it, undone together
│   └── Schedule
├── Plan look
│   ├── Wall broken, kusen cut at both jambs, plaster returned
│   ├── Panel at open angle with swing arc; sliding shows panel and arrow
│   └── Threshold lines where there is a level step
├── Section and elevation look
│   ├── Section: head and sill kusen profiles cut, latei cut, panel beyond or cut
│   └── Elevation: kusen, panel division, glass, opening direction in dashed lines
├── Quantities
│   ├── Count per type mark and size
│   ├── Kusen length, panel area, glass area
│   ├── Latei length, plaster return length
│   └── Hardware: hinges, handles, locks [6]
└── Later
    ├── Arched and shaped heads
    ├── Door in a sloped or curved wall, fine tuning
    ├── Corner and pivot doors
    ├── Custom panel designs drawn by you [6]
    └── Kusen detail at 1:5
```

### Window

```text
Window
├── Base shape
│   └── Hole in a host (wall)
├── Ways to draw it
│   ├── Click on a wall: preview follows; side of cursor sets the outside [2]
│   ├── Type distance from either wall end, Tab, click [2]
│   └── Place several at equal spacing: use Multiply [2]
├── Settings
│   ├── Position
│   │   ├── Held from: nearer end (default), start end, far end, or centre of wall
│   │   ├── Distance, measured to the kusen edge from the face of the meeting wall (check)
│   │   ├── Kusen position in wall depth: centre (default), flush outside,
│   │   │   flush inside, or typed offset (check)
│   │   ├── Sill height from story level (900) (check)
│   │   ├── Head height (2100); setting it changes window height (check)
│   │   └── Outside face: which side
│   ├── Shape
│   │   ├── Width, outside of kusen (600 per leaf) (check)
│   │   ├── Height, outside of kusen (1200) (check)
│   │   ├── Head: flat (default); arched [Later]
│   │   └── Divisions: columns (1), rows (1), each size typed or equal
│   ├── Build-up
│   │   ├── Kusen: aluminium or kayu; profile 100 x 45 / 120 x 60 (check)
│   │   ├── Panel type, per division
│   │   │   ├── Fixed (jendela mati) [2]
│   │   │   ├── Side hung casement [2]
│   │   │   ├── Top hung [2]
│   │   │   ├── Sliding [2]
│   │   │   ├── Louvre / nako [2]
│   │   │   └── Bouven, ventilation grille [2]
│   │   ├── Glass 5 (check)
│   │   ├── Hinge side and open direction, per leaf
│   │   ├── Reveal: plaster return inside and outside (on)
│   │   ├── Outside sill (ambang): projection 30, slope (check)
│   │   └── Balok latei: on, bearing 150 each side (check)
│   ├── Look
│   │   ├── Pens for kusen, glass, sill
│   │   ├── Show opening direction in elevation (on)
│   │   └── Marker on plan with type mark (on)
│   └── Info: S:Info; type mark (J1, J2 ...) (check)
├── Own edits
│   ├── Flip outside face (flip handle) [2]
│   ├── Click a division: set its panel type and hinge [2]
│   └── Change which end holds the distance [2]
├── Connects to
│   ├── Its wall
│   ├── Zone behind it
│   └── Dimensions
├── Updates by itself
│   ├── Hole follows wall moves and composite changes
│   ├── Held distance kept when the wall is stretched
│   ├── Turns red if it no longer fits or overlaps another hole
│   ├── Wall split: stays on the piece holding its centre; a split through it is refused
│   ├── Wall deleted: deleted with it, undone together
│   └── Schedule
├── Plan look
│   ├── Wall broken, kusen cut at both jambs, glass line, sill lines inside and out
│   ├── Plaster returned into the reveal
│   └── Window above cut height (ventilation) dashed
├── Section and elevation look
│   ├── Section: kusen head and sill profiles, glass, outside sill with drip, latei
│   └── Elevation: kusen, leaves, divisions, opening direction dashed
├── Quantities
│   ├── Count per type mark and size
│   ├── Kusen length, glass area, leaf area
│   ├── Sill length, latei length, plaster return length
│   └── Hardware [6]
└── Later
    ├── Arched, round and shaped windows
    ├── Corner window
    ├── Teralis, kisi-kisi, sun shades
    ├── Skylight in a roof
    └── Kusen detail at 1:5
```

### Opening

```text
Opening
├── Base shape
│   └── Hole in a host (wall or slab)
├── Ways to draw it
│   ├── Wall: click on the wall, set width [2]
│   ├── Slab: rectangle by two corners [2]
│   ├── Slab: any shape by clicking corners [2]
│   └── Circle: centre, radius [2]
├── Settings
│   ├── Position: in wall, held from either end as doors; sill (0). In slab, placed freely
│   ├── Shape: rectangle, circle, any shape; width 1000, height 2100 in walls (check);
│   │   depth: right through (default), or typed recess depth
│   ├── Build-up: reveal finish: plaster return (on), bare
│   ├── Look: cross or diagonal line for a void (on); dashed if above cut
│   └── Info: S:Info
├── Own edits
│   └── Turn right-through into a recess (niche) and back
├── Connects to
│   ├── Its wall or slab
│   └── Stair (the hole above a stair is this element, made automatically)
├── Updates by itself
│   ├── Follows host
│   └── Stair hole follows its stair
├── Plan look
│   └── Break in wall or slab; void marked with a diagonal
├── Section and elevation look
│   └── Empty hole with edge lines; recess shown with its back face
├── Quantities
│   └── Area or volume taken out; reveal length
└── Later
    └── Niche with shelf; box-out for AC and pipes
```

### Column

```text
Column
├── Base shape
│   └── Thing at a point
├── Ways to draw it
│   ├── Click a point [2]
│   ├── On every picked grid crossing [2]
│   └── Click, then set rotation [2]
├── Settings
│   ├── Position: anchor point of 9 (centre); base offset (0); top linked to story above
│   ├── Shape: profile (rectangle 300 x 300) (check), rotation (0), slant (0)
│   ├── Build-up: core material (beton bertulang); finish: none or plaster 15 (check);
│   │   kolom praktis favorite 130 x 130 (check)
│   ├── Look: cut hatch, poche solid at 1:100 (check); cross symbol off
│   └── Info: S:Info; column mark (K1, K2 ...)
├── Own edits
│   └── Change anchor point without moving the column
├── Connects to
│   ├── Walls, beams, slabs, grid
│   └── Roof (top trimmed)
├── Updates by itself
│   ├── Follows its grid axes if placed on a crossing
│   ├── Height follows story
│   └── Wall joints around it
├── Plan look
│   └── Cut section filled or hatched, over the wall skins by priority
├── Section and elevation look
│   ├── Cut: outline and hatch
│   └── Beyond: two edges
├── Quantities
│   └── Count per mark, height, concrete volume, formwork area
└── Later
    ├── Rebar: main bars and sengkang [6]
    ├── Footing / pondasi setempat, with the foundation tool
    ├── Segmented or tapered column
    └── Column following a custom profile [6]
```

### Beam

```text
Beam
├── Base shape
│   └── Path with a thickness
├── Ways to draw it
│   ├── Click start, click end [4]
│   ├── Chain [4]
│   ├── Curved [4]
│   └── On picked walls (ring balok) or grid axes [4]
├── Settings
│   ├── Position: reference line at centre or a side; top level (at story above, offset 0)
│   ├── Shape: straight or curved; slope (0)
│   ├── Build-up: profile 200 x 400 (check); material (beton bertulang)
│   ├── Look: hidden in plan below slab drawn dashed (on)
│   └── Info: S:Info; beam mark (B1, sloof S1, ring balok RB1) (check)
├── Own edits
│   └── Set each end level separately to slope it
├── Connects to
│   ├── Columns, walls, beams, slabs, roof
├── Updates by itself
│   ├── Ends stop at column faces
│   ├── Meeting beams joined by priority
│   └── Level follows story
├── Plan look
│   └── Two dashed edges when under a slab; solid when seen from above
├── Section and elevation look
│   ├── Cut: profile and hatch, merged with slab of the same material
│   └── Beyond: outline
├── Quantities
│   └── Length, concrete volume, formwork area
└── Later
    ├── Rebar [6]
    ├── Holes through beams
    ├── Haunch and tapered beam
    └── Steel connections
```

### Slab

```text
Slab
├── Base shape
│   └── Area with a thickness
├── Ways to draw it
│   ├── Corners one by one, close on first point [2]
│   ├── Rectangle by two corners [2]
│   ├── Click inside walls: takes the room outline [2]
│   └── Curved edges while drawing [2]
├── Settings
│   ├── Position: reference at top (default) or bottom; level (0); edge: free or held to wall face
│   ├── Shape: outline, holes, edge angle vertical (90)
│   ├── Build-up: composite: keramik 10 + spesi 30 + beton 120 (check); or one material
│   ├── Look: edge pen; floor pattern, e.g. keramik 600 x 600 (check), off by default
│   └── Info: S:Info
├── Own edits
│   ├── Add or remove a hole [2]
│   ├── Attach an edge to a wall face, or release it [2]
│   └── Move the floor pattern start point [3]
├── Connects to
│   ├── Walls, columns, beams
│   ├── Stair (hole and landing)
│   └── Railing on its edge
├── Updates by itself
│   ├── Attached edges follow walls
│   ├── Stair hole
│   └── Level follows story
├── Plan look
│   └── Edge lines; level change lines; floor pattern; hole with diagonal
├── Section and elevation look
│   ├── Cut: skins and hatches, joined with walls and beams by priority
│   └── Beyond: edge line
├── Quantities
│   └── Area, perimeter, volume per skin, tile count [6]
└── Later
    ├── Sloped wet areas and floor drain
    ├── Ramp
    ├── Paving as its own favorite (ceiling gets its own tool)
    └── Rebar [6]
```

### Zone

```text
Zone
├── Base shape
│   └── Area with a thickness
├── Ways to draw it
│   ├── Click inside walls: boundary found automatically [2]
│   ├── Draw the outline by hand [2]
│   └── Rectangle by two corners [2]
├── Settings
│   ├── Position: base (0); label place (centre, can be moved)
│   ├── Shape: automatic or manual boundary (automatic); measured to inside wall faces;
│   │   height 3000 (check)
│   ├── Build-up: floor, wall, ceiling finish names (keramik, cat, gypsum) (check)
│   ├── Look: tint colour by category; label shows name, number, area (finish off)
│   └── Info: S:Info; name (Ruang), number (automatic per story), category
├── Own edits
│   ├── Update boundary [2]
│   ├── Switch automatic to manual and back [2]
│   └── Separator line to split an open space without a wall [2]
├── Connects to
│   ├── Walls, columns, doors, windows around it
├── Updates by itself
│   ├── Boundary and area when walls change
│   ├── Turns red if the room is no longer closed
│   └── Room list
├── Plan look
│   └── Optional tint; name, number, area in m2 with 2 decimals (check)
├── Section and elevation look
│   └── Room name and floor level in section by itself, own switches; no outline (T42)
├── Quantities
│   └── Floor area, perimeter, wall area less openings, volume
└── Later
    ├── Finish take-off per room [6]
    ├── Window area against floor area check
    └── KDB and KLB totals (check)
```

### Stair

The stair follows a walking path with a width.

```text
Stair
├── Base shape
│   └── Path with a thickness
├── Ways to draw it
│   ├── Straight: click start (bottom), click direction [4]
│   ├── L: start, turn point, end [4]
│   ├── U with landing: start, first turn, second turn, end [4]
│   ├── Winder: draw as L or U, set the turn to winders [4]
│   └── Preview shows every tread and "20 x 175 / 280" beside the cursor
├── Settings
│   ├── Position
│   │   ├── From story level to story above (or typed height)
│   │   ├── Base offset (0)
│   │   ├── Path side: left, centre (default), right
│   │   └── Direction: up or down
│   ├── Shape
│   │   ├── Width (1000) (check)
│   │   ├── Number of risers (calculated, can be locked)
│   │   ├── Preferred riser (175), allowed 150 to 190 (check)
│   │   ├── Preferred tread (280), allowed 250 to 320 (check)
│   │   ├── Comfort rule 2R + T between 600 and 650 (check)
│   │   ├── Turn: landing (default) or winders
│   │   ├── Landing length (= width)
│   │   ├── Gap between U flights (100) (check)
│   │   └── Nosing (0); 20 (check) if wanted
│   ├── Build-up
│   │   ├── Structure: concrete waist slab (default), open treads, side stringers
│   │   ├── Flight thickness, measured square to the slope (120) (check)
│   │   ├── Landing thickness (120) (check)
│   │   ├── Tread finish (30 with spesi) (check), riser finish (20) (check)
│   │   └── Hole in slab above: automatic (on), headroom 2100 (check)
│   ├── Look
│   │   ├── Break line at cut height 1100 (check)
│   │   ├── Arrow with NAIK / TURUN (check)
│   │   ├── Step numbers (on)
│   │   └── Part above the cut: dashed (on)
│   └── Info: S:Info; stair mark (T1)
├── Own edits
│   ├── Move the turn: moves risers between flights [4]
│   ├── Set risers in the first flight [4]
│   ├── Landing to winders and back; winders per 90 turn (3) [4]
│   └── Lock tread, or fit tread to drawn length [4]
├── Connects to
│   ├── Slabs at bottom and top, hole above
│   ├── Railing
│   └── Walls beside it, beam at the top
├── Updates by itself
│   ├── Riser count and size when the story height changes
│   ├── Hole in the slab above
│   └── Railing
├── Plan look
│   ├── Home story: treads up to the break line, the rest dashed, arrow from the bottom, numbers
│   ├── Story above: whole flight seen from above, arrow TURUN, hole edge
│   └── Arrow starts with a dot at the first riser and ends with a head at the last
├── Section and elevation look
│   ├── Cut: treads, risers, waist, landing, finishes, joined to slabs
│   └── Beyond: step profile in edge pen
├── Quantities
│   ├── Risers, treads, concrete volume, formwork area
│   └── Finish area, nosing length
└── Later
    ├── Spiral and curved stairs
    ├── Balanced (dancing) winders
    ├── Bordes at different levels, split levels
    ├── Cantilever and floating treads
    └── Rebar [6]
```

#### How the step count works

```text
Step count
├── 1. Height H = finished floor to finished floor (from the stories)
├── 2. Risers n = H / preferred riser, rounded to a whole number
│       Example: 3500 / 175 = 20 risers
├── 3. Real riser R = H / n
│       If R is over the maximum, add one riser. If under the minimum, take one away
├── 4. Treads = risers minus number of flights (each flight ends on a landing or floor)
│       Straight, 20 risers: 19 treads = 5320 long
│       U, two flights of 10: 9 treads each = 2520 per flight, plus landing
├── 5. Flights share the risers as equally as possible; you can change the split
└── 6. Check 2R + T and headroom; warn, never block
```

```text
When the drawn length does not fit
├── Never changes by itself: floor height (from stories), stair width
├── Riser: always H / n
├── Default (tread locked)
│   ├── Tread stays 280
│   ├── Extra length goes to the landing
│   ├── Too short: stair runs past the drawn point; preview shows by how much
│   └── No turn (straight): stair ends where the steps end
├── Option "fit tread to length"
│   ├── Tread = flight length / treads, within the allowed range
│   └── Outside the range: shown in red with the nearest answer
└── Story height changes: n recalculated; start point and turns stay; far end moves
```

Winders are measured along a walking line at the middle of the width (check). The narrow end is at least 100 (check).

### Railing

```text
Railing
├── Base shape
│   └── Path with a thickness
├── Ways to draw it
│   ├── Click points along a path [4]
│   ├── Pick a stair side: follows the slope [4]
│   └── Pick a slab edge [4]
├── Settings
│   ├── Position: side offset (50) (check); base offset (0)
│   ├── Shape: height (1000) (check); straight or curved; follows stair or slab
│   ├── Build-up: top rail 50 x 50; posts 40 x 40 at 1000; infill: balusters at clear 100,
│   │   horizontal rails, glass panel, or none; material hollow besi (check)
│   ├── Look: pens; posts shown in plan (on)
│   └── Info: S:Info
├── Own edits
│   └── Move, add or remove a single post
├── Connects to
│   ├── Stair, slab edge, walls and columns at its ends
├── Updates by itself
│   └── Follows its stair or slab edge; infill re-spaced
├── Plan look
│   └── Two rail lines with posts; dashed above the cut
├── Section and elevation look
│   └── Rail, posts and infill in edge pen; cut profile where crossed
├── Quantities
│   └── Length, post count, baluster count, glass area
└── Later
    ├── Separate handrail on wall
    ├── Decorative infill panels [6]
    └── Parapet-mounted railing detail
```

### Gate

```text
Gate
├── Base shape
│   └── Hole inside a railing or fence
├── Ways to draw it
│   ├── Place on a railing or fence, then click the open side [4]
│   ├── One click [4]
│   └── Row with equal spacing [4]
├── Settings
│   ├── Position: side (right), hinge (start), hold and distance from end
│   ├── Shape: width (1000), height (0 = same as railing), leaf (single, double, sliding)
│   ├── Build-up: thickness (40), material (hollow besi)
│   └── Look: opening angle (90), type mark
├── Own edits
│   └── Flip opening side, swap hinge, centre, repeat
├── Plan look
│   └── Two posts from the railing, thin leaf outline, swing arc or sliding track
└── Quantities
    └── Count, area
```

### Roof

```text
Roof
├── Base shape
│   └── Area with a thickness
├── Ways to draw it
│   ├── Outline by corners, or rectangle [4]
│   ├── Pick the outer walls: outline made with overhang [4]
│   └── Then choose a start type
│       ├── Datar (flat): all edges 0
│       ├── Miring satu arah (shed): one edge slopes
│       ├── Pelana (gable): two opposite edges slope, two are gable ends
│       └── Limasan / perisai (hip): all edges slope
├── Settings
│   ├── Position
│   │   ├── Eave reference: top of ring balok, at story above (offset 0) (check)
│   │   └── Outline follows walls (on) or free
│   ├── Shape
│   │   ├── Per edge: slope or gable end
│   │   ├── Edge: square to the roof, level, upright (upright)
│   │   ├── Horn per ridge end: up, out, where it begins, curved or straight
│   │   ├── Reference plane: top, core top, core bottom, bottom (bottom); it stays, the roof moves
│   │   ├── Pitch per edge (30) (check); flat roof fall 2 percent (check)
│   │   ├── Overhang per edge (800) (check)
│   │   ├── Ridge: calculated; its height shown, can be typed to change the pitch
│   │   └── Holes
│   ├── Build-up (composite, thickness measured square to the slope)
│   │   ├── Genteng (40) (check); choice: genteng tanah liat, beton, metal, sirap
│   │   ├── Reng 30 x 40, spacing to suit genteng (check)
│   │   ├── Usuk / kaso 50 x 70 at 500 (check)
│   │   ├── Gording 80 x 120 at 1500 (check)
│   │   ├── Light steel as an alternative: reng and rangka baja ringan (check)
│   │   ├── Aluminium foil (on) (check)
│   │   └── Flat roof: pelat beton 120, screed, waterproofing (check)
│   ├── Look
│   │   ├── Tile direction pattern on plan and elevation (on)
│   │   ├── Edge finishes: lisplang 25 x 200 (check), nok, jurai tiles
│   │   └── Slope arrows with angle on roof plan (on)
│   └── Info: S:Info
├── Own edits
│   ├── Click an edge: slope or gable, pitch, overhang [4]
│   ├── All pitches at once [4]
│   └── Add or remove a hole [4]
├── Connects to
│   ├── Walls and columns below
│   ├── Ring balok, other roofs
│   └── Chimney or shaft through a hole
├── Updates by itself
│   ├── Ridge, hips and valleys recalculated when outline or pitch changes
│   ├── Walls under it trimmed to its underside; gable walls (sopi-sopi) rise to meet it
│   ├── A wall can be told not to trim
│   └── Outline follows walls if linked
├── Plan look
│   ├── Roof plan: eave outline, nok, jurai, talang jurai, slope arrows, pattern
│   └── Floor plan below: overhang outline dashed
├── Section and elevation look
│   ├── Cut: genteng, reng, usuk, gording as layers and sections, lisplang at the eave
│   ├── Elevation: true slope shape, tile pattern, ridge and hip lines, lisplang
│   └── Trimmed walls end cleanly on the underside
├── Quantities
│   ├── Sloped area, plan area
│   ├── Nok, jurai and eave lengths
│   └── Genteng count, reng and usuk lengths [6]
└── Later
    ├── Kuda-kuda and gording drawn as real members [5, by AI]
    ├── Two roofs merged with automatic valleys
    ├── Joglo and multi-pitch break in one roof
    ├── Gutter (talang) and downpipe
    ├── Dormer and skylight
    └── Parapet and flat roof drainage
```

### Curtain wall

```text
Curtain wall
├── Base shape
│   └── Path with a thickness
├── Ways to draw it
│   ├── Click start, click end [6]
│   ├── Chain or curved [6]
│   └── Rectangle [6]
├── Settings
│   ├── Position: reference line at frame centre; base (0); top linked to story above
│   ├── Shape: vertical spacing (1000), horizontal lines (at 900 and 2100) (check);
│   │   pattern from start, centre or end
│   ├── Build-up: mullion and transom profile 50 x 100 aluminium (check); panel glass 8 (check)
│   ├── Look: pens; glass tint
│   └── Info: S:Info
├── Own edits
│   ├── Move, add or delete one grid line [6]
│   ├── Change one panel: glass, solid, louvre, empty [6]
│   └── Change one panel to a door or opening window [6]
├── Connects to
│   ├── Normal walls, slabs, roof
├── Updates by itself
│   ├── Grid refits when length or height changes; hand-edited panels stay put
│   └── Joints with walls
├── Plan look
│   └── Mullions cut, glass line, door swing
├── Section and elevation look
│   ├── Cut: transom profiles and glass
│   └── Elevation: full grid and panel types
├── Quantities
│   └── Frame length, panel count and area per type
└── Later
    ├── Sloped curtain wall
    ├── Sun fins and cap profiles
    └── Secondary skin / roster patterns
```

### Plant

```text
Plant
├── Base shape
│   └── Foot of the trunk, a point
├── Ways to draw it
│   └── Click to place; every one grows differently
├── Settings
│   ├── Position: level above floor (0)
│   ├── Shape: species, height and crown (0 = usual), seed (its own number)
│   └── Look: leaves, fallen leaves, shadow (none, grey, hatched)
├── In sections: whole when its foot is behind the line, never cut
└── Commands: plant.place, plant.another ("Grow another one")
```

### Object

```text
Object
├── Base shape
│   └── Thing at a point
├── Ways to draw it
│   ├── Click to place [6]
│   ├── Click, then set rotation [6]
│   └── Snap back-to-wall [6]
├── Settings
│   ├── Position: anchor point (centre); level above floor (0); rotation (0)
│   ├── Shape: width, depth, height (from the block)
│   ├── Build-up: none
│   ├── Look: plan symbol in the drawing style; pen; fill
│   └── Info: S:Info; category: furnitur, sanitair, tanaman, orang, lampu, kendaraan
├── Own edits
│   └── Swap for another object, keeping place and rotation
├── Connects to
│   └── Floor or wall it sits on; zone
├── Updates by itself
│   └── Level follows story
├── Plan look
│   └── Its own 2D symbol, one shared drawing style
├── Section and elevation look
│   └── Simple outline from the front or side
├── Quantities
│   └── Count per type
└── Later
    ├── Make a block from my own drawing
    ├── Bring in a block file
    └── Add an object by AI request
```

---

## 4. Document tools

These are drawing items, not building elements. They use the same selection, modify and snapping trees.

### Dimension

```text
Dimension
├── Base shape: points attached to elements, along a path
├── Ways to draw it
│   ├── Chain: click points, Enter, click where the line goes [3]
│   ├── Click a wall: dimensions its ends, openings and crossings [3]
│   ├── Angle and radius [3]
│   └── Outside strings in three rows: openings, axes, total [3]
├── Settings
│   ├── Position: line offset from building (10 on paper) (check), spacing 8 on paper (check)
│   ├── Shape: horizontal, vertical, aligned
│   ├── Build-up: none
│   ├── Look: tick (default) or arrow; text 2.5 on paper (check); mm, no decimals
│   └── Info: S:Info
├── Own edits: add or remove a point in a chain; move one figure aside
├── Connects to: walls, openings, columns, grid, slab edges
├── Updates by itself: values and positions follow the elements; no typed false values
├── Plan look: thin line, ticks, figures above
├── Section and elevation look: same, for vertical and horizontal sizes [4]
├── Quantities: none
└── Later: running and cumulative dimensions
```

### Level mark

```text
Level mark
├── Base shape: point
├── Ways to draw it: click on a floor or a height in section [3]
├── Settings
│   ├── Position: the point; datum ±0.000 at Lantai 1 (check)
│   ├── Shape: plan symbol or section symbol
│   ├── Build-up: none
│   ├── Look: metres with 3 decimals, signed (check)
│   └── Info: S:Info; prefix (FFL, TOS) (check)
├── Own edits: none
├── Connects to: slabs, stories
├── Updates by itself: value follows the level it sits on
├── Plan look: target symbol with value
├── Section and elevation look: triangle on level line with value [4]
├── Quantities: none
└── Later: spot levels for site
```

### Text

```text
Text
├── Base shape: point (box)
├── Ways to draw it: click, type; or two corners for a wrapped box [3]
├── Settings
│   ├── Position: anchor, angle (0)
│   ├── Shape: box width
│   ├── Build-up: none
│   ├── Look: size on paper 2.5 (check), alignment, bold, background
│   └── Info: S:Info
├── Own edits: edit the words
├── Connects to: none
├── Updates by itself: size stays right at any scale
├── Plan look: as typed
├── Section and elevation look: placed on that view
├── Quantities: none
└── Later: project information fields in text
```

### Label

```text
Label
├── Base shape: point with a leader
├── Ways to draw it: click element, click where the text goes [3]
├── Settings
│   ├── Position: arrow point, text point
│   ├── Shape: leader straight or bent
│   ├── Build-up: none
│   ├── Look: text size, arrow or dot
│   └── Info: S:Info; content: ID, type, composite skins, size, or own words
├── Own edits: change what it reads; edit leader bend
├── Connects to: any element
├── Updates by itself: text follows the element's settings; goes when the element goes
├── Plan look: leader and text
├── Section and elevation look: same, useful for build-up notes [4]
├── Quantities: none
└── Later: keynote numbers with legend
```

### Line

```text
Line
├── Base shape: path
├── Ways to draw it: segment, chain, rectangle, arc, circle [3]
├── Settings
│   ├── Position: points
│   ├── Shape: straight or curved
│   ├── Build-up: none
│   ├── Look: pen weight, line type (solid, dashed, dash-dot), arrow ends
│   └── Info: S:Info
├── Own edits: none
├── Connects to: none
├── Updates by itself: none
├── Plan look: as set
├── Section and elevation look: added on top of a view for detail
├── Quantities: length
└── Later: insulation and break-line types
```

A line is for drawing notes only. It never stands in for a wall, grid or room.

### Fill

```text
Fill
├── Base shape: area
├── Ways to draw it: corners, rectangle, click inside closed lines [3]
├── Settings
│   ├── Position: outline, order front or back
│   ├── Shape: holes
│   ├── Build-up: none
│   ├── Look: solid or hatch, colour, pattern scale and angle, outline on or off
│   └── Info: S:Info
├── Own edits: add or remove a hole; move pattern start
├── Connects to: none
├── Updates by itself: hatch stays at paper scale
├── Plan look: as set
├── Section and elevation look: added on top of a view (soil, grass)
├── Quantities: area
└── Later: gradient
```

### Section

```text
Section
├── Base shape: path (the cut line)
├── Ways to draw it: click start, click end, click the looking side [4]
├── Settings
│   ├── Position: cut line, stepped allowed
│   ├── Shape: view depth 10000 (check), top and bottom limits
│   ├── Build-up: none
│   ├── Look: marker letter (A-A), drawing style, layer combination, scale 1:100
│   └── Info: S:Info; view name (Potongan A-A)
├── Own edits: flip looking side; add a step in the cut; open the view
├── Connects to: sheets
├── Updates by itself: the view redraws from the building
├── Plan look: cut line with arrows and letter
├── Section and elevation look: cut parts heavy, beyond in edge pen, level lines, ground line
├── Quantities: none
└── Later: interior elevations, detail views at 1:5 to 1:20
```

### Elevation

```text
Elevation
├── Base shape: path (the viewing line)
├── Ways to draw it: click start, click end, click the looking side; or all four at once [4]
├── Settings
│   ├── Position: viewing line
│   ├── Shape: view depth, limits
│   ├── Build-up: none
│   ├── Look: drawing style, layer combination, scale 1:100, shadows off
│   └── Info: S:Info; view name (Tampak Depan, Samping Kanan, Belakang, Samping Kiri)
├── Own edits: flip looking side; open the view
├── Connects to: sheets
├── Updates by itself: the view redraws from the building
├── Plan look: marker with name
├── Section and elevation look: nearer outlines heavier, ground line, level marks
├── Quantities: none
└── Later: material legend on the view
```

### Sheet

```text
Sheet
├── Base shape: area (the paper)
├── Ways to draw it
│   ├── New sheet: choose size and title block [3]
│   ├── Place a view: pick view and scale, click position [3]
│   └── To layout (bottom dock) / Place on layout (navigator): auto-save view, smart-place in largest free space, one undo step [3]
├── Settings
│   ├── Position: view placement on paper
│   ├── Shape: A3 landscape (default), A2, A1, A4, A0 (check)
│   ├── Build-up: none
│   ├── Look: title block, margins, north arrow, scale bar
│   └── Info: drawing number (A-101) (check), title, revision, date, project, client, scale
├── Own edits
│   ├── Crop a view; change its scale, style and layer combination; align, fit to drawing, bring to front
│   ├── Double click opens the view to edit; "Back to A-101" returns
│   └── Reorder and renumber sheets
├── Connects to: plan, section, elevation, schedules
├── Updates by itself: views, numbers, drawing list, section markers referring to sheets
├── Plan look: none
├── Section and elevation look: none
├── Quantities: sheet count (drawing list)
└── Later: detail markers cross-referenced between sheets
```

### Publish PDF

```text
Publish PDF
├── Base shape: none
├── Ways to use it
│   ├── Whole set, one click [3]
│   └── Chosen sheets only [3]
├── Settings
│   ├── Position: none
│   ├── Shape: paper size from each sheet, true scale
│   ├── Build-up: none
│   ├── Look: black and white or colour, from the drawing style
│   └── Info: file name: project_date_revision; folder: the project's pdf/
├── Own edits: none
├── Connects to: sheets, Google Drive
├── Updates by itself: none (each publish is a fixed record)
├── Plan look: none
├── Section and elevation look: none
├── Quantities: none
└── Later: compare with the previous revision
```

Sharp vector lines at true scale, searchable text.

---

## 5. Command list

The toolbar, shortcuts and AI all use these names. Modify commands are shared: `edit.move` on a door is the pitch's `door.move`, and `edit.split` on a wall is `wall.split`.

| Command | What it does | Step |
|---|---|---|
| `select.pick` | Select or add an element | 1 |
| `select.box` | Select by two-click box | 1 |
| `select.find` | Find and select by properties | 1 |
| `select.clear` | Deselect | 1 |
| `edit.settings` | Change settings on one or many | 1 |
| `edit.move` | Move, optionally keeping the original | 1 |
| `edit.paste` | Paste copied elements (with hosted openings) at a point onto any storey or project | 1 |
| `sheet.bringToFront` | Move a placed view on a layout above overlapping frames | 3 |
| `edit.rotate` | Rotate, optionally keeping the original | 1 |
| `edit.mirror` | Mirror, optionally keeping the original | 1 |
| `edit.multiply` | Repeat by number and spacing | 1 |
| `edit.stretch` | Move an end, corner or edge | 1 |
| `edit.split` | Cut into two | 1 |
| `edit.trim` | Shorten or lengthen to meet something | 1 |
| `edit.offset` | Parallel copy, or push an edge | 1 |
| `edit.addCorner` | Add a corner | 1 |
| `edit.removeCorner` | Remove a corner | 1 |
| `edit.roundCorner` | Round a corner | 1 |
| `edit.chamferCorner` | Chamfer a corner | 1 |
| `edit.curveEdge` | Curve or straighten an edge in plan | 1 |
| `edit.heightChange` | Slope, step or follow roof on an edge | 1 |
| `edit.verticalEdge` | Round, chamfer or taper a vertical edge | 6 |
| `edit.pickUp` | Take settings from an element | 1 |
| `edit.apply` | Put picked settings on elements (`parts` optional: `size`, `material`, `look`, `layer`) | 1 |
| `edit.delete` | Delete | 1 |
| `edit.undo` | Undo one action | 1 |
| `edit.redo` | Redo one action | 1 |
| `wall.draw` | Draw walls | 1 |
| `wall.setReference` | Change reference line without moving the wall | 1 |
| `wall.reverse` | Swap outside and inside | 1 |
| `wall.endFinish` | Set how a free end is finished | 1 |
| `wall.jointOverride` | Choose the through wall, unjoin or reset | 1 |
| `grid.draw` | Draw an axis or a set | 2 |
| `grid.rename` | Rename and renumber axes | 2 |
| `grid.spacing` | Change a spacing | 2 |
| `door.place` | Place a door | 2 |
| `door.flip` | Flip hinge or swing side | 2 |
| `window.place` | Place a window | 2 |
| `window.flip` | Flip the outside face | 2 |
| `window.setPanel` | Set panel type and hinge of one division | 2 |
| `host.holdFrom` | Choose which wall end holds a door, window or opening | 2 |
| `opening.draw` | Cut an opening in a wall or slab | 2 |
| `opening.depth` | Right through, or recess | 2 |
| `column.place` | Place columns | 2 |
| `column.anchor` | Change anchor point without moving | 2 |
| `slab.draw` | Draw a slab | 2 |
| `slab.hole` | Add or remove a slab hole | 2 |
| `slab.attachEdge` | Attach or release an edge to a wall | 2 |
| `slab.patternOrigin` | Move the floor pattern start | 3 |
| `zone.place` | Place a zone | 2 |
| `zone.resetLabel` | Move a room label back to the middle of its room | 4 |
| `section.roomLabel` | Move or reset a room label inside a section or elevation | 4 |
| `zone.update` | Recalculate the boundary | 2 |
| `zone.boundaryMode` | Automatic or manual boundary | 2 |
| `zone.separator` | Draw a room separator line | 2 |
| `beam.draw` | Draw beams | 4 |
| `beam.endLevel` | Set each end level | 4 |
| `stair.draw` | Draw a stair | 4 |
| `stair.split` | Move the turn or set risers per flight | 4 |
| `stair.turn` | Landing or winders | 4 |
| `stair.fit` | Lock tread or fit to length | 4 |
| `railing.draw` | Draw a railing or put it on a stair or slab | 4 |
| `railing.post` | Move, add or remove one post | 4 |
| `gate.place` | Place a gate inside a railing or fence | 4 |
| `gate.flip` | Flip which way a gate opens | 4 |
| `roof.draw` | Draw a roof | 4 |
| `roof.edge` | Set slope or gable, pitch, overhang per edge | 4 |
| `roof.horn` | One ridge end up, out, curved or straight, by itself | 4 |
| `roof.hole` | Add or remove a roof hole | 4 |
| `roof.trimWall` | Turn trimming on or off for a wall | 4 |
| `curtainwall.draw` | Draw a curtain wall | 6 |
| `curtainwall.gridLine` | Move, add or delete a grid line | 6 |
| `curtainwall.panel` | Change one panel, including to a door | 6 |
| `object.place` | Place an object | 6 |
| `object.swap` | Swap for another object | 6 |
| `dimension.draw` | Draw dimensions | 3 |
| `dimension.editPoints` | Add or remove a chain point | 3 |
| `level.place` | Place a level mark | 3 |
| `text.place` | Place or edit text | 3 |
| `label.place` | Place or edit a label | 3 |
| `line.draw` | Draw lines | 3 |
| `fill.draw` | Draw a fill | 3 |
| `section.draw` | Place a section line | 4 |
| `elevation.draw` | Place an elevation line | 4 |
| `elevation.four` | Place four elevations 3000 mm around the building (`Depan`, `Samping Kanan`, `Belakang`, `Samping Kiri`) | 4 |
| `sheet.new` | Make a sheet | 3 |
| `sheet.placeView` | Put a view on a sheet | 3 |
| `sheet.reorder` | Reorder and renumber sheets | 3 |
| `publish.pdf` | Publish sheets to PDF | 3 |
| `schedule.show` | Door, window or room schedule | 3 |
| `schedule.rab` | RAB rows with own prices | 6 |
| `schedule.rebar` | Rebar schedule | 6 |
| `view.plan` | Show the plan | 1 |
| `view.zoom` | Zoom and pan | 1 |
| `view.guide` | Add or remove guide lines | 1 |
| `view.snap` | Turn snapping on or off | 1 |
| `view.3d` | Show the building in 3D (perspective) | 1 |
| `view.iso` | Show the building in isometric | 1 |
| `view.style` | Switch drawing style | 3 |
| `view.grid` | Show or hide datum/grid lines in the current view (`on?: yes-no`) | D |
| `grid.showOn` | Choose which storeys display selected axes (`all`, `own`, `chosen`) | D |
| `style.save` | Save or update a custom drawing look in the project (`DataRecord` `for: 'look'`) | D |
| `style.delete` | Delete a custom drawing look from the project | D |
| `view.story` | Go to a story, show trace | 4 |
| `view.section` | Open a section or elevation | 4 |
| `layer.set` | Show, hide, lock a layer | 1 |
| `layer.combination` | Apply or save a layer combination | 1 |
| `story.edit` | Add, rename, delete, change height | 4 |
| `library.material` | Edit building materials and priorities | 1 |
| `library.composite` | Edit composites (changes every user of it) | 1 |
| `library.profile` | Edit profiles (changes every user of it) | 2 |
| `library.favorite` | Save or load a Favorite | 1 |
| `library.style` | Edit drawing styles | 3 |
| `library.titleBlock` | Edit the title block | 3 |
| `library.block` | Manage blocks | 6 |
| `settings.open` | Open the settings | 1 |
| `settings.set` | Change a setting: workspace, theme, units, background grid, 3D | 1 |
| `file.new` | New project | 1 |
| `file.open` | Open a project | 1 |
| `file.save` | Save now (also automatic) | 1 |
| `file.restore` | Restore a backup or pick between two versions | 1 |
| `file.underlay` | Open a scan, photo or PDF from Drive | 3 |
| `file.exportDxf` | Export DXF | 7 |
| `file.exportIfc` | Export IFC | 7 |
| `ai.ask` | Ask for edits, preview, accept or reject | 5 |
| `ai.newElement` | Ask for a new element recipe | 5 |

---

## 6. Decisions

Settled on 28 December 2026.

1. **Wall names** use the block thickness. "Bata ringan 150" shows its finished 180 beside it.
2. **Door and window distance** is measured from the face of the meeting wall to the kusen edge.
3. **A stair that doesn't fit** keeps its 280 tread. The landing absorbs the difference.
4. **Default kusen** is aluminium 4 inch. Kayu is a Favorite.
5. **Story level** is finished floor.
6. **Furniture:** a simple place-a-block tool comes in Step 3. The full Object tool stays in Step 6.
7. **Wall tests in Step 1:** 300 walls on one story, with line weights judged on screen. PDF and stories are tested again later.
8. **Roof framing** is drawn as layers first. Real kuda-kuda and gording come later.
9. **Ceiling (plafon), foundation and rebar** each become their own tool later. They aren't part of the essentials, but the architecture must leave room for them.
10. **Saving** goes straight into the Google Drive folder on this computer first. Google sign-in comes later, for other computers.
11. **2D, 3D and isometric** each get their own button. Simple 3D moves from Step 2 to Step 1. Changed on 29 December 2026: elements are drawn and edited in 3D and isometric as in plan, with the same tools, plus heights, slopes and the height of single points.
12. **Settings** hold the workspace, theme, units, background grid, and the 3D sky and ground.
13. **The Grid tool** (axes with bubbles) stays in Step 2 and gets its own button. The background grid is only a drawing aid.
