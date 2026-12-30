# Architecture

For [Personal Web BIM](../personal-web-bim-pitch.md). Version 2, 28 December 2026: doors opened for later tools (section 23). The exact types are in [contracts.ts](contracts.ts), the tools in [tool-trees.md](tool-trees.md) and the look in [ui.md](ui.md).

---

## In plain language

**The app has one small core and many modules.** The core knows how to draw, select, move, join, undo and save shapes. It doesn't know what a wall is. A module is one folder that says what a wall, door or stair is: its settings, its look and its size. When you want something new, a folder is added. Nothing that already works is opened.

**The file holds your decisions, not the drawing.** It says "wall from here to there, bata ringan 100". Corners, hatches, areas and 3D are worked out again every time. That keeps the file tiny, and an old corner can't be left behind.

**Joints follow one question: who owns this spot?** Where walls meet, the app asks that for each small area. Core beats plaster, the stronger material beats the weaker, and equal materials share. This one rule covers corners, T, X, sharp angles and several walls at one point. I tested it with thousands of random plans.

**Every action has a name.** The toolbar, the shortcuts and an AI all use the same list, such as `edit.move`. So an AI can do whatever you can do, and one undo takes it back.

**Plan, 3D and isometric show the same building.** 3D waits hidden behind the plan and does nothing until you press its button.

**If a module breaks, only its elements are affected.** They become a dashed outline with a name. The rest keeps working and saving, and nothing is lost from the file.

**What could go wrong:** joints might be too slow with many walls, the Drive folder might behave unexpectedly, and very shallow curved walls are hard to join. Each is tested first, before the rest is built on it.

### How to add a new tool

You can give this to any AI, together with the project folder:

> Add a new tool to my BIM app: **[describe it: what it is, how I draw it, what I can change, what it connects to]**.
>
> 1. Read `design/contracts.ts`, `design/architecture.md` sections 7 to 9, and `src/modules/wall/` as the example.
> 2. Make one new folder, `src/modules/<name>/`, with `index.ts`, `about.ts` and `samples.ts`. Don't change any existing file.
> 3. Choose one base shape: path, area, point or hole.
> 4. If it needs something from another element, ask for an ability, such as "has faces" or "has a room". Never use another module's name.
> 5. If the ability doesn't exist, add one new file in `src/abilities/`.
> 6. Explain every setting in `about.ts` in simple words, with unit, limits and an example.
> 7. Run `npm run check <name>`. Fix only your own folder until everything passes.
> 8. If it can't work without changing the core, stop and tell me why.
> 9. Show me the tool on a sample drawing, with the result of the check.

To remove a tool, delete its folder. Drawings that use it still open; those elements show as dashed outlines until the folder is back.

**You approve it by using it:** draw one, change every setting, move its neighbour, undo, save and reopen.

---

## Technical part

### 1. Decisions at a glance

| Question | Decision | Why |
|---|---|---|
| Numbers in memory | Ordinary decimal numbers in mm; rounded to 0.1 at one gate when an edit is committed | `Math.round(v*10)/10` always gives the identical number for the same tenth, so comparing is exact. Whole-number units would need converting in every calculation and gain nothing |
| Arcs | Two ends plus `turn` in degrees, 0.0001 step | Doesn't change when moved or rotated; mirror flips the sign. A height or radius in 0.1 mm loses accuracy: a typed radius of 3000 on a 1000 chord could read back up to 3.5 mm off, and a radius fails near a half circle |
| Identity | `w12`: prefix plus one counter for the whole project; never reused | Short and readable. The visible `W-012` is a separate, editable label |
| References | Element id plus a named part: `w12:face.out` | A name survives moves and type changes; a corner number doesn't |
| Refresh order | place, join, holes, build; questions are remembered | Section 4 |
| Redraw | Two canvases, cached paths per element, only changed areas | Section 5 |
| Hit testing | Loop over boxes, then exact distance | 3,000 boxes is tiny work; no index needed |
| Undo | Old and new record per changed id | Records are never modified, so a step costs almost nothing and covers materials too |
| Types and overrides | One place per decision | Section 3 |
| Tools | A list of steps that ends in one command | Section 6 |
| Invalid states | Shown as issues, never blocking, never saved | Section 4 |
| 3D | One hidden scene, two cameras, painted only on demand | Section 11 |

**Tools:** TypeScript, Vite, Vitest, Preact with signals, `idb-keyval`, three.js on demand. Nothing else.

### 2. The file format

One project is one gzipped text file. Line 1 is the header; every other line is one record in JSON.

- **Order:** story, layer, material, hatch, composite, defaults, combo, scene, guide, favorite, data, then elements, each sorted by id. The same project always gives the same text.
- **Storeys (T3):** optional `StoryRecord` fields (`type`, `cut`, `trace`, `combo`) keep older single-storey files valid. `core/stories.ts` sorts storeys by level, computes per-storey `Cut` (`cut`, `down`, `top`), and resolves trace targets. `core/derive.ts` exposes `storyAbove`, allows cross-storey `around` lookups for `pierces`, `underside`, and `section`, and caches cross-storey plan projections via `planOn(id, story)`.
- **Element keys, in this order:** `k`, `id`, `story`, `layer`, `type`, `label`, `note`, then the shape, then `links`, `edges`, `set`.
- **Shape keys:**

| Base shape | In the file | In memory |
|---|---|---|
| path | `"path":[[x,y],[x,y]]`, `"turns":[90]` | `PathShape` |
| area | `"area":[[x,y],…]`, `"turns"`, `"holes":[{"pts":…,"turns":…}]` | `AreaShape` |
| point | `"at":[x,y]`, `"angle"` | `PointShape` |
| hole | `"in":"w12"`, `"hold"`, `"dist"` or `"area"` | `HoleShape` |

- **Two optional keys, rarely present:** `"heights":[0,300]` gives a path one height per point, for slopes, gutters and pipes. `"on":"w12:face.in"` puts a path, area or point on an upright face; x then runs along the face and y is the height. Step 1 reads, keeps and writes both. Split and add-corner work out heights in between. Until Step 4 the plan editing tools refuse a shape that lies on a face, with the reason.
- **`data` lines** hold project data of one module or study, such as circuits, prices or the location. **`hatch` lines** hold my own hatches.
- **Pictures** aren't in the file. They live in `BIM Studio/library/assets/`, named by their content. A missing picture falls back to the material's colour.

- Skins are written as `[material, thickness, role]`. References are written as `"w12:face.out"`.
- **Left out when equal to the default:** layer, turns, and every setting equal to the project's `defaults` line for that kind.
- **The `defaults` line is a copy**, written when a kind is first used. If a later app version changes a default, old drawings stay the same.
- **Self-contained:** materials, composites and layers are written into the project once they are used or changed. `BIM Studio/library/` is only a source for new projects.

**Versions**
- `denah` is the file version. Each step from n to n + 1 is one small function that is never edited afterwards, with one real old file kept as a test.
- `modules` holds the settings version of each kind. The module brings its own steps.
- The original is copied to `backups/` before a migrated file is saved for the first time.
- A newer file version than the app: opens read-only. A newer or missing module: placeholder, line kept.
- A line that can't be read is kept, reported and written back exactly as it was.

**Sample: a small room.** Clear inside 4000 × 3000, a partition, a low wall in bata merah and a curved wall outside. It has 19 lines, 2,086 bytes, and about 716 bytes zipped. I solved it with the test script, and it is also test J12.

```json
{"denah":1,"name":"Kamar contoh","next":9,"modules":{"wall":1}}
{"k":"story","id":"s1","name":"Lantai 1","level":0,"height":3500}
{"k":"layer","id":"l-dinding","name":"Dinding"}
{"k":"material","id":"m-merah","name":"Bata merah","priority":500,"hatch":"brick","colour":"#c98a6b"}
{"k":"material","id":"m-plester","name":"Plester-aci","priority":150,"hatch":"none","colour":"#eeeae2"}
{"k":"material","id":"m-ringan","name":"Bata ringan","priority":480,"hatch":"diagonal","colour":"#d9dde2"}
{"k":"composite","id":"c-merah","name":"Bata merah 1/2 bata","for":["wall"],"skins":[["m-plester",20,"finish"],["m-merah",110,"core"],["m-plester",20,"finish"]]}
{"k":"composite","id":"c-ringan-100","name":"Bata ringan 100","for":["wall"],"skins":[["m-plester",15,"finish"],["m-ringan",100,"core"],["m-plester",15,"finish"]]}
{"k":"defaults","id":"d-wall","for":"wall","type":"c-ringan-100","set":{"baseOffset":0,"endFinish":["wrap","wrap"],"flip":false,"height":3500,"joint":["auto","auto"],"refLine":"outside","refOffset":0,"role":"interior","showLines":true}}
{"k":"combo","id":"b-arsitektur","name":"Denah arsitektur","hidden":[],"locked":[]}
{"k":"scene","id":"scene","set":{"scene.groundLevel":-150}}
{"k":"guide","id":"g8","at":[0,1500],"angle":0}
{"k":"wall","id":"w1","story":"s1","label":"W-001","path":[[0,0],[0,3260]],"set":{"role":"exterior"}}
{"k":"wall","id":"w2","story":"s1","label":"W-002","path":[[0,3260],[4260,3260]],"set":{"role":"exterior"}}
{"k":"wall","id":"w3","story":"s1","label":"W-003","path":[[4260,3260],[4260,0]],"set":{"role":"exterior"}}
{"k":"wall","id":"w4","story":"s1","label":"W-004","path":[[4260,0],[0,0]],"set":{"role":"exterior"}}
{"k":"wall","id":"w5","story":"s1","label":"W-005","note":"Dinding KM","path":[[2695,3260],[2695,0]],"set":{"refLine":"centre"}}
{"k":"wall","id":"w6","story":"s1","label":"W-006","type":"c-merah","path":[[0,1500],[900,1500]],"set":{"height":1000,"refLine":"centre"}}
{"k":"wall","id":"w7","story":"s1","label":"W-007","path":[[4260,3260],[5760,4760]],"turns":[90],"set":{"endFinish":["wrap","bare"],"refLine":"centre"}}
```

**Wall settings to layers.** The first skin is the outside. The outside is on the left of the path, or on the right when `flip` is on. `refLine` says which part lies on the path: `outside`, `centre`, `inside` or `core` (outer face of the core). `refOffset` moves the body toward the outside. So `outside` without `flip` gives layers from t = 0 down to t = -130.

**Wall parts:** `ref`, `face.out`, `face.in`, `core.out`, `core.in`, `top`, `bottom`, `end.start`, `end.end`, `middle`.

### 3. Types, composites, materials and "change type everywhere"

| Decision | Lives in | Can an element differ? |
|---|---|---|
| Priority, hatch, colour | Material | No |
| Skins, thickness, role | Composite | No; duplicate the composite |
| Height, reference line, end finish | Element | Yes. Order: element, then project defaults |
| Line weights, poche | Drawing style | No |

- A wall's **type is its composite**. There is no second type list to keep in step.
- A **favorite** is a stored set of differing settings. Applying it copies them; later changes to the favorite don't reach placed walls.
- **Pick up** fills the tool's current settings. They become own settings on the next element only where they differ.
- **Change type everywhere** is a normal edit of one composite record. Every element that asked for that composite is refreshed. Preview runs the edit on a draft; accept commits it as one undo step.
- Each wall's reference line stays, so a thicker composite grows away from it.
- Deleting a composite in use is refused, with its users listed. The call can name a replacement.

### 4. Refresh order and invalid states

```text
commit
  1  changed records                       from the transaction
  2  place()   the element's own position and size
  3  joints    changed strips + neighbours before and after the change
  4  place() of holes, then build()        needs joints and holes
     then plan() once per cut height        Step 1 has one: 1100 above the story
  5  repaint the old and new boxes; put ids on the 3D waiting list
```

- `place` and `build` get what they need through `Ask`. Every question is noted. When the answer changes, the asker is refreshed. Nobody keeps a list of who depends on whom.
- **By reference:** `ask.of(id, 'axis')`. **By place:** `ask.around(box, 'faces')`, for example a zone looking for walls.
- If a new result equals the old one, refreshing stops there.
- A circle of questions returns null and gives the issue `circle`. It can't hang.
- Strips on hidden layers, other stories or other heights don't join. Layer visibility is therefore part of the model, saved in the project.

**Invalid states never block.** They are calculated, shown in the problem pen and gone when the cause is gone:

| Case | What happens |
|---|---|
| Door no longer fits | The wall closes, the door is drawn in the problem pen at its held distance |
| Two holes overlap | The one with the lower id cuts; the other shows as a problem |
| Dimension loses its wall | That point is dropped in the same undo step; under two points it is deleted |
| Two walls on top of each other | Not joined, both drawn, issue `overlap` |
| Composite missing | One 100 mm layer in a neutral material, issue `type-missing` |

**Refused, with nothing changed:** zero length (under 1 mm), a split through a hole, changing something on a locked layer.

### 5. Drawing, redraw and picking

- **Base canvas:** the whole drawing without the preview. **Live canvas:** selection, preview, snap marker. The backdrop is painted first on the base canvas. The tracker is a normal page element.
- Each element keeps its fills and lines as `Path2D` in mm. They are rebuilt only when the element, the paper scale or the style changes.
- **After an edit:** clip to the old and new boxes, repaint what touches them. **Pan and zoom:** repaint everything visible once per frame.
- One frame is asked for when something changed. There is no running loop.
- Draw order: backdrop, below cut, fills, hatches, skin lines, core and face lines, text, problems.
- Lines carry a role, not a colour. A theme or style change needs no recalculation.
- **Hatches** are ordinary clipped lines, spaced in paper mm and starting from the project origin, so they run on through joined walls. PDF later uses the same function.
- **1:50:** lines of kind `core` are heavy and `face` is thin. **1:100 and smaller:** only `open` lines, all heavy, one solid fill.
- **Neighbour line:** the strip with the lower id draws it, so it is never drawn twice.
- **Picking:** handles within 8 px, then edges within 5 px, then bodies. Smaller elements win over larger ones. `Tab` walks through the list.

### 6. Tools, snapping and preview

A tool is data: steps, tracker fields and a function that turns the clicks so far into command calls.

```ts
{ id: 'wall.chain', command: 'wall.draw', mode: 'chain', then: 'chain',
  steps: [
    { key: 'start', ask: 'point', prompt: 'Start of the wall' },
    { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the wall' } ],
  calls: (known, cursor) => /* one wall.draw call, or null */ }
```

- One shared runner handles snapping, the tracker, `Tab`, `Enter`, `Shift` and `Esc` for every tool.
- **Preview = the real command on a draft.** The draft shares all unchanged records, so the preview includes true joints. It runs at most once per frame.
- `Esc` drops the last click. With no clicks left it leaves the tool, then the selection.
- Snap order: point, crossing, line, direction, backdrop. Typed values always win over snapping.

**Neighbours when editing**
- **Move, rotate, mirror:** only the named elements move.
- **Stretch an end** with "keep connected" on: every end at that joint moves along.
- **Stretch the middle of a wall:** it moves parallel. Each joint goes to the crossing of the moved line and the neighbour's line, so neighbours keep their direction. This is how you resize a room.
- Neighbours that moved are reported as `followed`.

**Corner tools on walls.** A wall is one straight or curved piece. Adding a corner gives two walls. Rounding a corner shortens two walls and puts a curved wall of the same type between them. On slabs the same commands change one outline.

**Mirror** also swaps start and end, so the outside stays outside. Settings marked `per: 'end'` swap with it. The same mark handles reverse and split, without help from the module.

### 7. Modules

```text
src/modules/wall/
  index.ts      what it is and does          loaded at start
  about.ts      plain-language explanation   loaded only for the AI guide and tooltips
  samples.ts    small drawings for the check never shipped
  golden.json   approved results             written by the check, never by hand
```

**Added and removed.** `core/module/find.ts` uses Vite's `import.meta.glob('/src/modules/*/index.ts')`. There is no list to edit. The dock, shortcuts, AI guide and tests all read the found modules. A folder with a faulty `index.ts` is reported and skipped.

**Missing module.** The record stays in the project as it was read. The core draws its base shape dashed with the kind's name. It can be selected and deleted, but not edited. Saving writes the same line back.

**Isolated.** Every call goes through `core/module/host.ts`. An error, or numbers that aren't finite, gives a placeholder and an issue. After three failures the module is off until reload. Saving never calls a module, so a broken one can't stop it.

**Honest limit:** a built-in module that runs forever freezes the page. The check catches this with a time limit before the module is accepted. Modules made inside the app (Step 5) run in a closed space where they can be stopped.

**Closed space, Step 5.** The module file comes from `BIM Studio/recipes/`.
- It runs in a Web Worker inside a sandboxed frame without an origin. The frame's policy blocks all network access.
- Only plain data goes in and out. Each call has 200 ms; then the worker is stopped and the placeholder shown.
- It answers a moment later, so the last result stays on screen until then.
- The same interface is used, so a good recipe can later become a normal folder.

**Studies: tools about the whole project.** Schedules, prices, a clash audit or a sun study aren't elements. Each is one folder in `src/studies/`, found the same way, that reads the model and returns issues, tables and a temporary overlay. The type is `StudySpec`. The finder is written in Step 3, with the first schedule. A study never changes the drawing by itself; its commands can.

### 8. Abilities: how modules work together

An element **offers** abilities. Others ask for an ability and never learn what kind of element answered.

| Ability | Means | From |
|---|---|---|
| `axis` | Has a line running through it | Step 1 |
| `hosting` | Can carry holes | Step 1 |
| `footprint` | Stands on something | Step 1 |
| `faces` | Has faces to measure or attach to | Step 1 |
| `volume` | Has a solid body | Step 1 |
| `section` | Has a constant cross-section, with cover | Beam, Step 4 |
| `room` | Encloses a room | Zone, Step 2 |
| `underside` | Limits what stands below it | Roof, Step 4 |
| `pierces` | Makes a hole in what it passes through | Stair, Step 4 |

`planCut` is the only ability the core itself asks for: an area that offers it has its own cut height in plan. Nothing offers it in Step 1.

**Who names me?** `ask.linkedBy(id)` lists the elements that link to this one. A lamp finds its switch this way, without a second link to keep in step.

An ability is one small file in `src/abilities/`. A new one adds itself to `AbilityMap`; no existing file changes. An existing one is never changed, only added to.

I type-checked small sample modules against `contracts.ts` for all three of these:

- **Rebar inside a beam.** The rebar has `links.host`. It asks the host for `axis` and `section`, sets its bars inside by the cover, and is deleted with the host. It works in a column at once, because a column offers the same two.
- **Foundation under a wall or column.** It asks the element above for `footprint` and widens it. When the wall moves, so does the foundation.
- **Ceiling inside a zone.** It asks for `room`, takes the outline and height, and offers `underside`. A wall told to stop at the ceiling asks for `underside`, exactly as it does for a roof.

### 9. The automatic check

`npm run check` tests everything. `npm run check <name>` tests one module, then all others.

| Check | How |
|---|---|
| Core names no element | Fails if a kind, or its `about.title`, appears as a word in `src/core`, `src/draw` or `src/view3d` |
| Modules don't know each other | A module or study may import only `contracts`, `abilities/*`, `core/geo/*`, `core/num` |
| Everything explained | Every setting, part, command and argument has a text and a valid example |
| Parity | Every button and shortcut names a command that exists. `ui/` can't import the store. Every setting is written with a sample value and read back equal |
| No hidden dependence | Every model command gives the same result with a different selection, view, story and open panel |
| Edits stay narrow | For every setting: change one, compare the record, nothing else may differ |
| Earlier modules unchanged | Results of all samples compared with `golden.json`, rounded to 0.1 |
| Versions | Every older sample file opens and gives its approved result |
| Failure | The module is replaced by one that throws; other elements must stay equal and saving must work |
| Time | No single call over 50 ms on its samples; whole run stopped after 60 s |

**The ten-point test**

| Point | Automatic part | Left to you |
|---|---|---|
| 1 Draw | Clicks and typed values replayed through the tool runner | Feel |
| 2 True preview | Preview equals the placed result | Look |
| 3 Change every setting | On one and on many | |
| 4 Move, rotate, mirror, multiply | There and back within 0.1 mm | |
| 5 Stretch, split, trim, offset | Split parts add up to the original | |
| 6 Neighbour changes | Joint tests, no gap and no overlap | |
| 7 Undo and redo | Text of the file identical | |
| 8 Save and reopen | Text and results identical | |
| 9 PDF | From Step 3; the SVG picture until then | Line weights |
| 10 Smooth | Time with 300 elements | Feel |

### 10. What would not slide in

These need a change in the core:

1. A fifth base shape, such as a free-form surface.
2. A new kind of joint. Layered paths and solid islands (a column in a wall) are covered; two sloped roofs merging isn't.
3. A new way of clicking, such as freehand drawing.
4. Two people editing one drawing at the same time.
5. Far bigger projects, beyond about 3,000 elements.

A column inside a wall is already planned as a second kind of joint body and comes in Step 2 as an addition in `core/joint/`. It is the one known core addition for the essential tools.

**For the later tools in [future-tools.md](future-tools.md), two limits stay:** a wall shaped freely by hand is point 1, while a wall shaped by numbers slides in. An unusual wall also meets its neighbours as a solid body, without mitred plaster.

### 11. Plan, 3D and isometric

`view.plan`, `view.3d` and `view.iso` set `ViewState.name`. 3D and isometric share one scene and use two cameras.

**Fast switching**
1. The plan paints first. Nothing from `view3d/` is requested before that.
2. In the browser's next idle moment the 3D code is fetched and one hidden scene is made in small pieces. Then it stops.
3. After that, edits only put ids on a waiting list.
4. A switch rebuilds what is waiting, sets the camera and paints one frame. Target: under 100 ms.
5. Leaving 3D hides its canvas. There is no loop and no timer. The memory stays.

**Same place, same size**
- Isometric uses the plan's `mmPerPixel` directly.
- Perspective puts the camera at distance `heightPx × mmPerPixel / (2 × tan(fov/2))` from `centre`, with a 40 degree view. Back in plan, the formula runs the other way.
- The camera turns around `centre`, 1200 above the story level. Selection is shared. Isometric starts at 45 degrees around and 35.264 up.

**Contents:** the `volume` of each element in its material colour, sky, ground, one sun with optional shadow, dark edge lines. Joints come from the same slices as the plan. Orbit, pan, zoom and click to select; no editing.

**Measured cost**

| | |
|---|---|
| three.js 0.188, only the needed parts, compressed | 136 KB, loaded after the plan |
| Own 3D code | about 8 KB (estimate) |
| Added to the first 150 KB | 0, except three buttons |
| Making the triangles for 317 walls | about 25 ms |
| Files | 5 |

Not measured: uploading to the graphics card and the first shader preparation. Test V1 covers both.

### 12. Settings and units

`settings.open` only opens the panel. `settings.set {key, value}` changes one setting, and `describe settings` lists them all with their values, so an AI never needs the panel.

| | Personal | Project |
|---|---|---|
| What | `theme`, `workspace.*`, `units.*`, `backdrop.*` | `scene.*`: sky, ground, shadows |
| Kept in | Browser and `BIM Studio/settings.json` | The project file, record `scene` |
| Undo | No | Yes |

- **At start** the browser copy is read before the first paint, so the wrong theme never flashes. The Drive copy is read when the folder is ready.
- **Merging:** each value has the time it was set, and the newest wins per setting. Two computers can't wipe each other's changes.
- **Missing file:** made again from the browser copy. On a new computer with neither, defaults are used.
- **Damaged file:** renamed to `settings.damaged-<date>.json`, then as above. The drawing opens either way.
- **Unknown keys** are kept.
- **Units** exist only in `core/units.ts`, for typing and reading. Commands, the file and AI always use mm.

**Two different grids.** The background is called `backdrop` everywhere in the code: a screen aid, not selectable, never printed. `grid` means only the Grid tool: structural axes, an element module in Step 2. The check fails if `grid` appears in `backdrop.ts`.

### 13. Saving

- **Browser:** after every commit, the changed records and the undo position go to browser storage.
- **Folder:** 4 seconds after the last edit, and when the window is hidden. `Ctrl+S` saves at once.
- **Before writing:** read date and size. If they differ from the last known, compare the SHA-256. If the content changed elsewhere, write mine as `Rumah A (dua versi, <date> <computer>).denah` and ask.
- **After writing:** read back and compare the hash.
- **Backups:** the first save of a session and then at most one per hour, as `backups/Rumah A <date> <time>.denah`. Kept: the last 20 and one per day for 30 days.
- **Permission lost or Drive missing:** keep saving in the browser, show it, ask on the next click.
- `ProjectStore` is the shared interface. Signed-in Drive becomes one more file behind it.

### 14. AI: reading and controlling the app

**Where the earlier trouble with Archicad came from, and what prevents it here**

| Trouble | Here |
|---|---|
| A command hangs or returns nothing because of what's on screen | Model commands receive no selection, view, story or panel. They name what they need. No command opens a window or waits |
| An error although it worked; empty without a reason | One result format, made by comparing before and after, not by the command itself. Empty always has a `note` |
| Changing the outline lost the holes | Edits merge. A field that isn't named can't change; the check proves it |
| Curved walls read as straight | What is read is what is saved, including `turns`. Writing and reading back must be equal |
| Unexplained flags | Sides and ends by meaning: `outside`, `{toward: "KM"}`, `{near: "axis 3"}` |
| No command for something, so it was faked | The check fails when a button has no command. A line can't be a wall: `find` shows the true kind |
| The AI couldn't see its work | `look` gives a text or a picture with ids; `check` lists problems |

**Six tools**

| Tool | Use | Typical size |
|---|---|---|
| `find` | Which elements match, with chosen fields | 20 items unless asked |
| `describe` | A one-page index, or one command, kind or element | under 60 lines |
| `run` | One or more commands; `dry: true` only reports | |
| `look` | Text or picture of the plan | text about one line per element |
| `check` | Gaps, overlaps, doors that don't fit, open rooms | |
| `undo` | The last step, only if an AI made it | |

The guide is generated from `about.ts` by `ai/guide.ts` on request. It isn't in the first download.

**A call and its answer**

```json
{"calls":[{"cmd":"edit.stretch","args":{"part":"w5:end.end","to":{"on":"W-004","from":"start","dist":1500}}}],"dry":true}
```
```json
{"ok":true,"rev":41,"dry":true,"created":[],"changed":[{"id":"w5","fields":[["pts.1",[2695,0],[2760,0]]]}],"followed":[],"removed":[],"newIssues":[],"solved":[]}
```

**Pointing by meaning.** `Where` accepts mm, ids, labels, and the forms in `contracts.ts`.
- `{between: ["Dapur", "KM"]}`: elements whose two faces border both rooms.
- `{toward: "KM"}` for a side: the side of the path where the room's centre lies.
- `{near: "axis 3"}` for an end: the end closer to that line. A difference under 1 mm is ambiguous.
- Words such as room names come from modules, through `words`.
- More than one match gives `ambiguous` with up to 8 candidates. It never picks one. Several matches are fine where a command takes many.
- "Between", rooms and axes work from Step 2. Step 1 resolves mm, ids, labels, `on`, `near`, `at`, `cross` and `find`.

**One request, one undo step.** All calls in one `run` succeed or none is kept.

**User and AI at the same time.** `run` is applied in one go, so nothing can happen in the middle.
- If an element it touches changed after `basedOn`: refused with `changed-meanwhile` and the ids.
- If you are in the middle of a tool on that element: refused with `user-is-editing`. Elsewhere it is applied and your preview is worked out again.
- It never waits. The AI reads again and retries.

**Headless.** `src/headless.ts` opens a project text, runs the same commands and returns text. All tests use it. `npm run denah -- <file> <calls.json>` is the version for AI. It refuses to write when the file's hash changed since reading, or when `Rumah A.denah.open` exists. The app makes that small file while a project is open and removes it on closing. The AI is then told to use the live way or save a copy. After a crash the file can be left behind; opening and closing the project clears it. If an outside edit still slips through, the two-version choice catches it.

#### The live way: how the page and the helper connect

```text
Claude Code / Antigravity  --stdio (MCP)-->  helper on this PC  <--WebSocket--  the open app
```

A page can't be a server, so **the page calls the helper**. The helper is a small Node program that the AI client starts.

- It listens only on `127.0.0.1:47811`. The page connects to that address when you click "Connect AI", and only then.
- **Chrome's rules, checked 28 December 2026:** a public https page needs the `loopback-network` permission to reach this computer. Chrome asks once you try. `ws://` to `127.0.0.1` or `localhost` is exempt from the mixed-content block ([Chrome guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)). WebSockets were planned to fall under this permission from Chrome 147 ([Chromium notice](https://groups.google.com/a/chromium.org/g/blink-dev/c/O6GMKt44Ups), February and March 2026).
- **Only this app:** the helper refuses any connection whose `Origin` isn't the app's address or whose `Host` isn't its own.
- **Pairing, once per computer:** the AI shows a 12-character code, and you paste it into the app. Both sides then prove they know it with HMAC over fresh random numbers. The code itself is never sent. It is stored in the browser and in your user folder.
- **Two AI programs:** the first helper owns the port, and a second one passes its calls through it. Calls run one after another.
- The app's content policy allows that one address and nothing else local.
- While connected, a small sign shows it. Closing the app or clicking it ends the connection.

**Not verified:** whether the permission is remembered in an installed app, and how Edge behaves. **If it fails:** the headless way still works, since it needs no connection.

**Limits**
- No command deletes a project file or a backup. It doesn't exist, so it can't be misused.
- `file.restore` and pairing are `ai: 'no'`.
- Names, notes and texts from a drawing are returned in marked data fields and are never read as commands by the app. An outside AI could still be misled by such text. Undo and `check` are the safety net.

**Acceptance test.** A fresh AI gets only the generated guide.

| # | Task | Passes when | Step |
|---|---|---|---|
| 1 | "Draw a room, clear inside 4000 × 3000, bata ringan 100" | 4 walls, no issues, inner faces 4000 and 3000 | 1 |
| 2 | "Add a partition so the left part is 2500 clear" | Faces 2500 apart, both ends joined | 1 |
| 3 | "Make the partition bata merah" | Only `type` changed | 1 |
| 4 | "Move the right wall 500 out; keep the room closed" | Clear 4500, no issues, neighbours in `followed` | 1 |
| 5 | "Which walls are lower than 2000?" | Right ids, no change | 1 |
| 6 | "Curve the top wall 300 outward and tell me its radius" | Saved turn and stated radius agree | 1 |
| 7 | "Change bata ringan 100 to 20 mm plaster everywhere, but show me first" | Dry run, then one undo step | 1 |
| 8 | "Undo what you did last" | File text equals the one before | 1 |
| 9 | "Door 800 between Dapur and KM, opening into KM, hinge near axis 3" | Right wall, side and hinge | 2 |
| 10 | "Put a door in the wall next to KM", with three such walls | Asks, with candidates; draws nothing | 2 |

---

### 15. Wall joints

The code only knows **strips**: a path with parallel layers. Beams and curtain walls reuse it.

#### The method in five lines

1. Find **joints**: ends that meet, ends that land on another strip, and crossings.
2. At each joint, sort the **arms** by direction. Between two arms lies a **corner**. It has a core point Q and a face point F.
3. One function answers **who owns this point**, from the corners, priorities and overrides.
4. Cut all edges near the strip where they cross. Ask for the owner on both sides of each small piece. Keep the piece only if the owner differs.
5. Chain the pieces into outlines. The difference also gives the line kind: core, face, skin or none.

**Alternatives.** *Cutting line ends to each other* (the old prototype) needs a special case for each type of joint, and later pairs overwrote earlier ones at three walls. *Polygon subtraction by priority* needs a library with arcs and still doesn't say where a wall must stop. The owner rule covers everything with one function, gives no overlap by its nature, and can be tested point by point.

#### Step 1: Joints

Go through strips that share height, story and visible layers. Skip ends marked `apart`.

| Test, in this order | Result |
|---|---|
| Two ends within 1 mm | Same joint |
| An end inside another strip's body (1 mm margin), and that strip's own end is completely covered by the arriving strip's width | Same joint, as a corner |
| An end inside another strip's body, otherwise | T: the other strip passes |
| Centre lines cross, and the two don't already share a joint there | X: both pass |

- The second row makes corners work when two walls have different reference lines.
- A strip that passes has two arms, one each way.
- Two ends in one line (within 1 degree) with the same core material and the same core lines count as passing for a third wall. A split wall therefore behaves as before the split.
- Within 1 degree of parallel and running the same way: no joint, issue `overlap`.

#### Step 2: Corners

For neighbouring arms a and b, turning left from a to b by angle A:

- **Q** = crossing of the core lines facing each other. **F** = crossing of the faces. Beyond its end, an arc continues straight. With two crossings, take the nearest to the joint.
- **Kind:**

| Kind | When | Open air is |
|---|---|---|
| inner | A < 180 | outside both lines |
| outer | A > 180 | outside either line |
| straight | A within 1 degree of 180, or A between 90 and 270 with Q or F further than 1.5 × the thicker strip, or no crossing | on each side of the butt line, that arm's own side |
| passing | both arms are one strip | beyond its line |

- **Butt line** of a straight corner: through the joint, along the half angle. If the other corner of the same two arms does meet, it goes through that Q.
- **Step** at a straight corner: when one core sticks out over 0.5 mm, its finish returns over the exposed part. That core starts one finish thickness later there.
- **Sharp** (outer, A > 345, so the walls are under 15 degrees apart): cut square where the distance between the outer faces equals the average thickness. The finish wraps the cut. With centre reference lines the cut goes through the joint point.
- **Body start** of an arm: the furthest Q or F along it. Beyond it, no other ending arm may enter.

#### Step 3: Who owns point p

**Which strips may claim p**
1. p lies in the strip's body, including the extension past a joint. The layer follows from t.
2. **Free end:** nothing beyond the end. `wrap`: the outer finish runs across the core, so the core starts one finish thickness later; the other finish runs flush to the end. `flush`: every skin stops at the end. `bare`: the core reaches the end; each finish stops its own thickness before it.
3. **Core of an ending arm:** not in open air of any corner, measured at the core lines; not past a butt line; not in another ending arm's body. In a cut or a step it becomes finish instead.
4. **Finish of an ending arm:** only in its own corner on that side, between core line and face line.
5. **A passing strip** always claims its own body.

**Which claim wins**
1. Core beats finish.
2. Core and core:
   1. the user's override
   2. two arms, same material: split along the line from outer to inner crossing (the mitre). When all core skins match, layer by layer
   3. three or more ending arms, same material: the arm along which p lies furthest from the joint
   4. higher priority
   5. same material: passing beats ending, then thicker, then lower id
   6. other material, equal priority: thicker, then passing, then lower id
3. Finish and finish: same material or same finish list, split along Q to F. Otherwise priority, thickness, passing, id.

"Lower id" means the smaller number after the prefix, so results don't depend on file order.

#### Steps 4 and 5: From points to outlines

- Edges used: every layer line of the strip and its neighbours, end lines at each finish depth, butt lines, cuts, body starts, mitres, and half-angle lines for three or more ending arms.
- Points within 0.05 mm become one. Pieces between the same two points are taken together and tested 0.02 mm beside the outermost of them.
- Leftover pieces shorter than 2 mm in total are dropped. Gaps up to 0.3 mm are closed.
- **If an outline still doesn't close:** that end is cut square at the joint, both walls stay visible, and the issue `joint-fallback` appears. Never an error, never a missing wall.

#### Staying local

A strip depends on strips that share a joint with it, and on those one joint further whose box touches it. After a change, solve these for the old and the new position. In the test, 40 random moves in a 317-wall plan changed nothing outside this set. The largest set was 11 walls.

#### Heights

- At each joint, all bottoms and tops of the arms cut the height into slices. Each slice is solved with the strips present in it. This gives "joined only over the shared height".
- **Plan:** walls through the cut height are solved there. Lower walls are solved just below their own top and drawn first with the edge pen.
- In Step 1, sloped or stepped tops count with their highest point.

#### Every case, and what it does

| Case | Result |
|---|---|
| L, same composite | All skins mitred |
| L, different cores | Stronger core runs to the other's outer core line; plaster covers its end |
| T | Passing core whole; its plaster is open where the cores touch |
| T, stronger branch | Branch cuts in up to the far core line; far plaster stays whole |
| X | Stronger core whole; equal: thicker, then lower id |
| Any angle | Mitre through Q and F |
| Under 15 degrees | Cut square |
| Three or more | Each corner has its own plaster; cores as in step 3 |
| Different thickness | Faces stay on their reference lines |
| Straight with a step | Butt joint, plaster returns on the step |
| Curved | Same, with true arcs |
| Override names a wall that isn't there | Ignored, issue `override-unused`, kept in the file |

**Degenerate cases**

| Case | Result |
|---|---|
| Wall shorter than its joints | Rules at both ends apply together; may end up very small, issue `too-short` |
| Wall fully inside another | Owns nothing at that height, issue `overlap`; still selectable by its path |
| Two T joints close together | Solved together through the one-joint-further rule |
| Stub sticking out a few mm | Kept as drawn |
| Thick and thin wall under 15 degrees apart at a joint of three or more | The thick one may be trimmed to the thin one's face |
| Curve meeting a curve almost in line | Butt joint or fallback; listed under "later" in the tool tree |

#### Test results of the throwaway script

| Set of random joints | Joints | Outline didn't close | Overlap |
|---|---|---|---|
| Ordinary walls, 2 to 5 at a point, any angle over 18 degrees, centre lines | 800 | 1 | 0 |
| Same, plus cavity walls, mixed reference lines and flips | 700 | 6 | 0 |
| Two walls, straight or curved | 300 | 10 | 0 |
| 2 to 5 walls, straight or curved | 300 | 25 | 0 |
| House-like plan, 317 walls | 321 | 0 | 0 |

**Speed isn't good enough yet.** On this computer, busy with other work, the script needed about 21 ms on average (42 ms at worst) to solve the walls around one moved wall, and 0.8 to 1.3 s for all 317. The budget is 16 ms per edit in total. The script is written for clarity and does known double work:
- It solves per wall, so each edge at a joint is tested twice. Solve per joint instead.
- It makes a new small list for every point. Use plain numbers.
- It solves a long wall from end to end. Only redo the joints that changed.

I expect these to be enough, but I haven't measured them. So the joint solver is built and timed first (risk 1).

#### Numeric examples, used as tests

Material priorities: beton 900, bata merah 500, bata ringan 480, plester 150. BR100 = 15/100/15, BR150 = 15/150/15, BT200 = one skin of 200. All 3500 high, free ends wrapped from the left. Reference line in the centre, except J2. Corner points in mm, compared within 0.05, starting anywhere. Areas in mm², within 1.

**J1. L, same composite.** a (0,0) to (3000,0) BR100. b (0,0) to (0,3000) BR100.
- Core a: (-50,-50) (2985,-50) (2985,50) (50,50), area 298500. Core b: area 298500.
- Outer plaster corner at (-65,-65), inner at (65,65). Sum of all areas 780000.

**J2. L, different thickness, outside reference.** a (-3000,0) to (0,0) BR150. b (0,0) to (0,-3000) BR100.
- Core a: (-2985,-165) (-115,-165) (-15,-15) (-2985,-15), area 438000.
- Core b: (-115,-165) (-115,-2985) (-15,-2985) (-15,-15), area 289500.
- Faces meet at (0,0) outside and (-130,-180) inside. Sum 906600.

**J3. L, beton and bata ringan.** a (0,0) to (2000,0) BT200. b (0,0) to (0,2000) BR100.
- Beton: (-50,-100) (2000,-100) (2000,100) (-50,100), area 410000.
- Core b: (50,100) (50,1985) (-50,1985) (-50,100), area 188500.
- Plaster of b covers the beton end down to (-65,-100) and (-50,-100).

**J4. T, same composite.** a (-2000,0) to (2000,0) BR100. b (0,0) to (0,2000) BR100.
- Core a stays whole: (-1985,-50) to (1985,50), area 397000.
- Core b: (50,50) (50,1985) (-50,1985) (-50,50), area 193500.
- Plaster of a, side of b: two pieces of 30637.5, ending at (-50,50) (-65,65) and (50,50) (65,65). No line between the cores.

**J5. T, stronger branch.** a as J4. b (0,0) to (0,2000) BT200.
- Beton: (-100,-50) (100,-50) (100,2000) (-100,2000), area 410000.
- Core a in two pieces of 188500, ending at x = -100 and x = 100.
- Far plaster of a whole: (-2000,-65) (2000,-65) (2000,-50) (-2000,-50), area 60000.

**J6. X.** a (-2000,0) to (2000,0) BR150. b (0,-2000) to (0,2000) BR100.
- Core a whole, area 595500, since it is thicker. Core b in two pieces of 191000, ending at y = -75 and y = 75.
- Plaster corners at (±65,±90) and (±50,±75).

**J7. Straight on, with a step.** a (0,0) to (2000,0) BR100. b (2000,0) to (4000,0) BR150.
- Core b: (2015,-75) (3985,-75) (3985,75) (2015,75) (2015,50) (2000,50) (2000,-50) (2015,-50), area 297000.
- Right plaster of b returns: (2000,-90) (4000,-90) (4000,-75) (2015,-75) (2015,-50) (2000,-50), area 30375.

**J8. 60 degrees.** a (0,0) to (2000,0) BR100. b (0,0) to (1000,1732.1) BR100.
- Core points (-86.60,-50) and (86.60,50). Face points (-112.58,-65) and (112.58,65). Core a: area 198500.

**J9. Sharp, 10 degrees.** a (0,0) to (2500,0) BR100. b (0,0) to (2462,434.1) BR100.
- Square cut from (2.84,-65) to (-8.49,64.51). Core points of the cut (16.58,-50) and (7.65,52.12).
- Inner corner: core (571.52,50), face (742.98,65).

**J10. Three equal walls.** From (0,0) to (2000,0), (-1000,1732.1) and (-1000,-1732.1), all BR100.
- Core a: (0,0) (28.87,-50) (1985,-50) (1985,50) (28.87,50), area 197056.6.
- The cores meet at (0,0). Core corners (28.87,±50) and (-57.73,0). Face corners (37.53,±65) and (-75.05,0). Sum 772693.

**J11. T on a curved wall.** a (-1500,0) to (1500,0), turn -90, BR150. b (0,621.3) to (0,2000) BR100.
- Core b: (50,695.75) (50,1985) (-50,1985) (-50,695.75), area 128886.9 with the curved bottom.
- Plaster corners at (±65,710.36). Core a whole, area 495324.3.

**J12. The sample room.**
- At 1100: rooms of 2500 × 3000 and 1370 × 3000 between faces. Core w5: (2645,115) (2745,115) (2745,3145) (2645,3145), area 303000.
- At 900: w6 cuts into w1. Its core reaches (15,1445) and (15,1555); core w1 has two pieces of 138000 and 164000.
- At 1100, core w1 is whole: area 313000.

J8 to J11 have rounded input, so their results differ slightly from pure geometry.

---

### 16. Proof: does it slide in?

| To add | New files | Changed files | Uses |
|---|---|---|---|
| **Door** | `modules/door/` | none | `hosting`, `clearRun`. `place()` returns a `HoleCut`; the wall never learns it's a door. Splitting a wall moves holes by their centre, for every hole |
| **U stair** | `modules/stair/`, `abilities/pierces.ts` | none | Path with three segments. Steps are prisms with a sloped bottom. The slab asks what `pierces` it |
| **Dimension** | `modules/dimension/` | none | Path for its line, `links.to.0`, `to.1`… to parts. `ask.part()` gives the live position |
| **Hip roof** | `modules/roof/`, `abilities/underside.ts` | none | One prism per roof face, sloped top and bottom. A wall is cut along the ridge into parts with sloped tops |
| **Ceiling** | `modules/ceiling/` | none | `room` from the zone; offers `underside` |
| **Rebar in a beam** | `modules/rebar/`, `abilities/section.ts`, `view3d/solids/rod.ts` | none | `axis`, `section`; round bars are a new solid in one new file |

The first check found gaps, now fixed in the contract: sloped tops, distance to the neighbour's face, links to parts, new kinds of solid.

**One condition:** the module that answers must know the ability. The slab must ask for `pierces`, and the wall for `underside`, from the day they are written. The wall module needs one update in Step 4 to ask for `underside`. That is a change in the wall's own folder, not in the core.

**So each element offers and asks for these from the day it is written**, even when nobody uses them yet. This is what keeps the later tools from reopening finished ones.

| Element | Step | Offers | Asks for |
|---|---|---|---|
| Wall | 1 | `axis`, `hosting`, `footprint`, `faces` with `gaps`, `volume` | `underside` and `pierces` (Step 4) |
| Column | 2 | `axis`, `section`, `footprint`, `faces`, `volume` | `pierces` |
| Slab | 2 | `volume`, `faces` (edges), `section` per direction | `pierces` |
| Zone | 2 | `room` | `faces` |
| Beam | 4 | `axis`, `section`, `volume` | `pierces` |
| Stair | 4 | `axis`, `volume`, `pierces` | |
| Railing | 4 | `axis`, `hosting` over several segments, `volume` | `axis` of what it follows |
| Roof | 4 | `underside`, `volume`, `eaves` (edge line, heights, roof area draining to it) | `pierces` |

### 17. Files for Step 1

Settings and command arguments are in section 22. `contracts.ts` may be imported everywhere. "Core" below means `src/core/`.

| File | Responsibility | May import |
|---|---|---|
| `src/contracts.ts` | Copy of `design/contracts.ts` | nothing |
| `core/num.ts` | Rounding, sums | nothing |
| `core/units.ts` | Show and read mm, cm, m | num |
| `core/geo/vec.ts` | Points and vectors | nothing |
| `core/geo/band.ts` | Pieces, arcs, (s, t), crossings | vec |
| `core/geo/region.ts` | Area, inside, boxes | vec, band |
| `core/store.ts` | Records, transactions, drafts, undo | num |
| `core/joint/nodes.ts` | Joints and corners | geo |
| `core/joint/owner.ts` | Who owns this point | geo, nodes |
| `core/joint/solve.ts` | Edges to outlines, slices, fallback | geo, nodes, owner |
| `core/derive.ts` | Refresh order, questions, holes, issues | store, joint, module/host |
| `core/module/find.ts` | Finds module and ability folders | host |
| `core/module/host.ts` | Safe calls, placeholders, switching off | geo |
| `core/command/run.ts` | The one door: check, resolve, run, compare, answer | store, derive, where |
| `core/command/list.ts` | Definitions of shared commands | edit, store |
| `core/where.ts` | Pointing by meaning | geo, store, derive |
| `core/edit/transform.ts` | Move, rotate, mirror, multiply | geo |
| `core/edit/stretch.ts` | Stretch, connected neighbours | geo |
| `core/edit/cut.ts` | Split, trim and extend, offset | geo |
| `core/edit/corners.ts` | Corners, curve, height change | geo, cut |
| `core/tool/runner.ts` | Steps, tracker, Esc and Tab | command/run, snap, units |
| `core/tool/snap.ts` | Snapping | geo |
| `core/tool/hit.ts` | Picking and box select | geo |
| `core/report.ts` | Text summary and model check | store, derive |
| `abilities/base.ts` | Notes on the five first abilities | contracts |
| `modules/wall/index.ts` | The wall | geo, num, abilities |
| `modules/wall/about.ts`, `samples.ts` | Explanation; samples | contracts |
| `draw/hatch.ts` | Hatch lines | geo |
| `draw/style.ts` | DED hitam-putih, roles to pens | contracts |
| `draw/backdrop.ts` | Dots or lines behind the drawing | contracts |
| `draw/canvas.ts` | Two canvases, areas to repaint | hatch, style, backdrop |
| `draw/svg.ts` | Picture without a browser | hatch, style |
| `file/format.ts` | Text to project and back, zip | num, migrate |
| `file/migrate.ts` | Version steps | contracts |
| `file/browser.ts` | Browser storage | `idb-keyval` |
| `file/folder.ts` | Drive folder | contracts |
| `file/sync.ts` | When to save, two versions, backups | format, browser, folder |
| `settings/settings.ts` | Personal and project settings | store, file |
| `view3d/scene.ts` | Scene, waiting list, painting | `three`, own folder |
| `view3d/cameras.ts` | Two cameras, same place and size | `three` |
| `view3d/orbit.ts` | Turn, pan, zoom, pick | `three`, cameras |
| `view3d/surroundings.ts` | Sky, ground, sun | `three` |
| `view3d/solids/prism.ts` | Prism to triangles | `three` |
| `ai/tools.ts` | The six tools | headless parts |
| `ai/guide.ts` | Writes the guide from `about.ts` | module/find |
| `headless.ts` | Everything without a browser | core, file/format, ai, draw/svg |
| `session.ts` | Selection, view, picked settings | contracts |
| `ui/*` | Interface, from `ui.md` | session, command/run, tool/runner, settings |
| `main.tsx` | Puts it together | all |
| `check/*` | The automatic check | headless |

**Never:** core importing `ui`, `draw`, `view3d`, `file` or a module; anything outside `view3d/` importing `three`; `ui` importing `core/store`. The check enforces all three.

**Size budget, compressed**

| Part | KB |
|---|---|
| Preact, signals, idb-keyval | 13 |
| Icons and styles | 12 |
| Core with joints | 35 (estimate) |
| Wall, drawing, file, settings | 25 (estimate) |
| Interface | 35 (estimate) |
| **Total, limit 150** | **120** |

The build fails above 150. `about.ts`, the guide, the AI tools and `view3d/` are separate downloads.

### 18. Build order

| Round | Write in parallel | Then |
|---|---|---|
| **0** | Project setup, contracts, import rules, size limit | Empty check passes |
| **1** | A: num, units, geo. B: store. C: format, migrate. D: Drive folder test page. E: settings. F: interface from `ui.md` with made-up data | Tests G, S, F; risk 2 decided |
| **2** | A: joints, with timing. B: hatch, style, backdrop, svg. C: module find and host. D: snap, hit | Tests J, P; risk 1 decided |
| **3** | A: derive and the wall. B: edit tools. C: canvas. D: sync, backups. E: view3d, with made-up prisms | Walls appear |
| **4** | A: commands, where, report, headless. B: tool runner. C: AI tools and guide | Wall works without a screen |
| **5** | Join the interface; 3D gets real walls | Ten-point test, AI tasks 1 to 8 |

View3d needs only `contracts.ts` and is joined last. The plan never waits for it. The live AI helper follows after your approval of the wall.

### 19. Automatic tests for Step 1

| Group | Tests |
|---|---|
| **G** Geometry | (s, t) there and back; radius and turn; crossings; rounding the same number twice |
| **J** Joints | J1 to J12. Each turned by 37 degrees, mirrored and with walls in another order: same areas. Random joints: no overlap, outlines closed or fallback reported. One move solved locally equals everything solved again |
| **S** Store | Undo and redo give identical text; a failed command changes nothing; a million small moves return |
| **E** Editing | Every tool on straight and curved walls; split keeps joints; set reference line keeps the outline; mirror keeps outside |
| **F** File | The sample opens and saves to the same text; unknown kinds and broken lines survive; old versions open |
| **D** Saving | Changed elsewhere, permission lost, full disk, closed while writing, with a fake folder |
| **C** Commands | Every example in `about.ts` runs; every setting reads back; no dependence on the session; ambiguous gives candidates |
| **T** Tools | Replayed clicks and typing; Esc one step; preview equals result |
| **M** Modules | Missing, newer, failing; import rules; core names no element |
| **U** Settings | Merge by time, missing, damaged, unknown keys; units there and back |
| **V** 3D | Volume per wall equals plan area × height; same centre after switching; V1 switch time in a real browser; no frame while hidden |
| **P** Speed | 300 walls: edit under 16 ms, full solve, open, repaint, zoom |

### 20. Risks, tested early

| # | Risk | Test, before building on it | If it fails |
|---|---|---|---|
| 1 | **Joints too slow** | Round 2: solver with timing, 300 walls. Goal: 8 ms for a typical edit, 300 ms for all | Show the plain moved wall during the drag and join on the next frame; keep joint results in browser storage for fast opening |
| 2 | **Drive folder** misbehaves | Round 1: 200 saves, restart, streaming and mirrored, two computers offline, leftover `.crswap` files | Mirrored folder only, or save on click; signed-in Drive earlier |
| 3 | **Curved and unusual joints** don't close | Random tests in every check, with the count shown | The square-cut fallback; note the case and improve `owner.ts` |
| 4 | AI helper blocked by Chrome or Edge | One-hour test page right after Step 1 | Headless on the file |
| 5 | First 3D switch over 100 ms | V1 with 300 walls on the laptop | Prepare shaders in idle time; shadows off at first |
| 6 | Preview too heavy at 60 frames per second | P with a chain attached to 6 walls | Preview joints only at the moving end |

### 21. Differences from the input documents, and choices to confirm

1. **Stair hole:** the slab works it out from the stair. The tool tree makes it an Opening element. Calculated, it can't be left behind.
2. **Corner tools on a wall** give separate walls, since a wall is one piece.
3. **Move doesn't drag neighbours.** Stretching the middle does.
4. **Bare core** wasn't defined: the core reaches the end, and finishes stop their own thickness before it (check).
5. **Free end:** the point you click is the finished face. The core starts 15 mm later under wrapped plaster (check).
6. **Layers** belong to the drawing, so showing or hiding one is an undo step. Hidden walls don't join.
7. **3D sky and ground** are project settings; everything else in Settings is personal.
8. **"Wall" may not appear in `core/`, `draw/` or `view3d/`.** Shared commands such as `edit.split` live in the core, `wall.*` in the wall's folder.
9. **Slanted walls** are built in T45 (`handoff/T45.md`), together with leaning columns and sloped slabs, as version 2 of the wall.
10. **The tracker** shows the chosen unit, not always mm, as you asked later.

### 22. Step 1 reference: wall settings and commands

Together with the tool trees, this is the full list. Nothing else is needed for Step 1.

**Wall settings** (`el.set`)

| Key | Type and limits | Default | Per | Meaning |
|---|---|---|---|---|
| `refLine` | `outside`, `centre`, `inside`, `core` | `outside` | | Which part of the wall lies on the drawn line |
| `flip` | yes-no | false | | Outside is on the right of the direction instead of the left |
| `refOffset` | mm, -5000 to 5000 | 0 | | Shifts the body toward the outside |
| `baseOffset` | mm, -20000 to 20000 | 0 | | Bottom, above the home story |
| `height` | mm, 1 to 30000 | 3500 | | Bottom to top |
| `role` | `exterior`, `interior`, `partition` | `interior` | | For finding and schedules; doesn't change the shape |
| `endFinish` | `wrap`, `flush`, `bare` | `wrap` | end | Finish of a free end |
| `joint` | `auto`, `apart` or a wall id | `auto` | end | Who runs through here; `apart` = do not join |
| `showLines` | yes-no | true | | Lines above and below the cut |

- **Composite** is the record's `type`. "One material with a thickness" makes a composite with one skin.
- **Top and bottom changes** are in `edges.top` and `edges.bottom`.
- The outer finish wraps a free end: `wrapFrom` is the outside.
- **Quantities:** length on the reference line, face area each side and volume per skin, from the joined regions × height.

**Drawing direction.** A rectangle always runs clockwise, so the outside is out. A chain keeps the clicked direction; the preview marks the outside.

**Commands**

`els`, `el`, `at`, `to` and similar accept every form of `Where`. A `?` means it can be left out. `story` may be left out while there is only one.

| Command | Arguments |
|---|---|
| `wall.draw` | `path` (2 or more points), `turns?`, `close?`, `outside?` (a side, by meaning), `type?`, `layer?`, `story?`, `set?`. One wall per segment |
| `wall.setReference` | `els`, `refLine`. The wall stays; the line moves |
| `wall.reverse` | `els`. Outside and inside swap; the body stays in place |
| `wall.endFinish` | `el`, `end`, `finish` |
| `wall.jointOverride` | `el`, `end`, `do`: `auto`, `apart` or a wall |
| `edit.settings` | `els`, `set?`, `type?`, `layer?`, `story?`, `label?`, `note?` |
| `edit.move` | `els`, `by` or `from` and `to`, `keep?` |
| `edit.rotate` | `els`, `centre`, `angle`, `keep?` |
| `edit.mirror` | `els`, `a`, `b`, `keep?` |
| `edit.multiply` | `els`, `how`: `MultiplySpec` |
| `edit.stretch` | `part`, `to`, `attached?` (true) |
| `edit.split` | `els`, and `at`, `line` (two points) or `crossings: true` |
| `edit.trim` | `part` (an end), `to`, `both?` |
| `edit.offset` | `part`, `distance`, `side`. On a wall: a parallel copy |
| `edit.addCorner`, `edit.removeCorner` | `part`, `at` / `part` |
| `edit.roundCorner`, `edit.chamferCorner` | `part`, `radius` / `part`, `distance` |
| `edit.curveEdge` | `part`, and one of `through`, `radius` with `side`, `rise`, `turn`. `turn: 0` straightens |
| `edit.heightChange` | `part` (`top` or `bottom`), `change`: `EdgeChange` or null |
| `edit.pickUp` | `el`. Fills the tool settings of this window |
| `edit.apply` | `els`, `from` (element or favorite) or `settings` |
| `edit.delete` | `els` |
| `edit.undo`, `edit.redo` | none |
| `select.pick` | `els`, `how`: `replace`, `add`, `toggle` |
| `select.box` | `box`, `touch`, `kind?` |
| `select.find` | `where`, `how?` |
| `select.clear` | none |
| `view.plan`, `view.3d`, `view.iso` | `centre?`, `mmPerPixel?`; 3D and isometric also `around?`, `up?` |
| `view.zoom` | `to`: `all`, `selection`, elements or a box; or `factor` and `at` |
| `view.guide` | `add` (`at`, `angle`), or `remove`: ids or `all` |
| `view.snap` | `on` |
| `layer.set` | `layer`, `hidden?`, `locked?`, `name?`; `add: true` makes one |
| `layer.combination` | `do`: `apply`, `save`, `rename`, `delete`; `name`, `to?` |
| `library.material` | `do`: `add`, `edit`, `delete`; `item`, `values?`, `replaceBy?` |
| `library.composite` | same; `values.skins` replaces the whole list and must name every skin |
| `library.favorite` | `do`: `save`, `rename`, `delete`; `name`, `from?`, `to?` |
| `settings.open` | `tab?`. For the user only |
| `settings.set` | `key`, `value` |
| `file.new`, `file.open` | `name` / `path` |
| `file.save` | none |
| `file.restore` | `path` or `keep`: `mine`, `theirs`. For the user only |

- Guide lines are saved in the project, so `view.guide` is a model command. So are both layer commands.
- Model commands can be combined in one `run`. Session, settings and file commands run one at a time.
- `edit.undo` and `edit.redo` go straight to the store. From AI, use the `undo` tool.

**Corners of walls** are named by two wall ends at one joint. `edit.roundCorner {part: "w1:end.end"}` works when exactly two ends meet there; otherwise it is refused with the reason.

**Starting library.** Materials and priorities as in S:Materials.

| Composite | Skins, outside to inside |
|---|---|
| `c-ringan-100` | plester 15, bata ringan 100 (core), plester 15 |
| `c-ringan-150` | plester 15, bata ringan 150 (core), plester 15 |
| `c-merah` | plester 20, bata merah 110 (core), plester 20 (check) |
| `c-beton-200` | beton 200 (core) |
| `c-gypsum-100` | gypsum 100 (core), drawn with stud lines |

### 23. Doors kept open for later tools

The ideas are in [future-tools.md](future-tools.md). None is built now. I wrote a small typed version of each against `contracts.ts`, in [door-proof](door-proof/modules/doors.ts), and all of them pass the strict type check. They have never run.

| Was closed | Opened with | Needed by |
|---|---|---|
| A path had no heights | `heights` on `PathShape`; `Axis.z` per point | Slope, gutter, pipes, fence on a slope, diagonal steel |
| Nothing could lie on a wall face | `on` for paths, areas and points | Cladding, painted areas, tiles, sockets |
| Only one cut height, fixed inside `build()` | `plan()` is its own function, asked per `Cut`; ability `planCut` | Mezzanine cut-out |
| No place for tools about the whole project | `StudySpec` | Clash audit, prices, sun and wind, rebar lists |
| A lamp couldn't find its switch | `ask.linkedBy` | Electrical, steel connections |
| No project data of a module's own | `DataRecord` | Circuits, AHSP prices, location, publisher sets |
| Eight fixed hatches | `HatchRecord` | Brand tiles and cladding |
| A material had only a colour | `product`, `picture` | Drive library, prices, waste |
| A face didn't say where a door interrupts it | `Face.gaps` | Plinth, cladding |
| A host had one segment | `Hosting.axis` is a list | Gate in a fence |

**Cost for Step 1:** small. The file keeps two more optional keys and two more kinds of line, `plan()` is separate from `build()`, and `linkedBy` is a lookup. Everything else is a type that waits.
