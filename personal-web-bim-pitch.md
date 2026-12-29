# Personal Web BIM

A private BIM drawing studio in the browser. It draws as cleanly as Rayon and Synaps, thinks like Archicad, keeps every file in my Google Drive, and gains new features by asking AI.

Version 3, 28 December 2026. Built from scratch. The tools are planned in [essential-bim-tools.md](essential-bim-tools.md).

## 1. The idea

I want to open a link on any computer, continue the same drawing, change anything in it, and send a good-looking PDF.

Four things decide every choice, in this order:

1. **Light.** It opens fast and never lags while I draw.
2. **Editable.** Every element can be changed fully after it's placed.
3. **Beautiful.** Both the interface and the drawing itself.
4. **Mine.** It knows Archicad habits and Indonesian construction, and it grows when I need something.

## 2. Only for me

The app has one user. My preferences are built in as the defaults, and the whole site sits behind a lock that accepts only my email address.

## 3. What I take from each inspiration

| From | Take | Leave out |
|---|---|---|
| **Rayon** | Plans that look finished by default, reusable styles, drag-in blocks, a calm canvas | Real-time teamwork, video, marketing decks |
| **Synaps** | Connected walls, doors and stairs; plan shadows; 3D as another view of the same building | AI that designs the whole plan for me |
| **Archicad** | Stories, layers and layer combinations, reference lines, composites, Element IDs, Favorites, familiar shortcuts | Deep dialogs, dozens of palettes, teamwork server |

## 4. How it stays small: few shapes, many recipes

The core of the app only understands four shapes:

| Base shape | Elements made from it |
|---|---|
| **Path with a thickness** | Wall, beam, railing, curtain wall, sloof, gutter |
| **Area with a thickness** | Slab, roof, ceiling, zone, paving |
| **Thing at a point** | Column, furniture, lamp, tree |
| **Hole in a host** | Door, window, opening |

An element is a **recipe**: one file that holds its settings, plan look, 3D shape, section, quantities and edit points. The wall, door and stair that come with the app are recipes too, written in the same format as anything added later.

Anything that works on a base shape works for every element made from it: selecting, snapping, preview, moving, splitting, trimming, undo and layers. None of these is written twice.

## 5. Our own file format

One project is one file. The working name is `Rumah A.denah`.

**It stores decisions, not shapes.** The file says "wall W-012, type bata ringan 150, from here to there, on story 1". The app redraws the joints, hatches, 3D and sections from that. Finished shapes are never saved.

**It stores only what differs.** Settings that come from the type aren't repeated on every element.

**It's readable.** Inside is plain text in real millimetres, one line per element, zipped. AI can read it directly, and I can always recover a drawing without the app.

I tested this with made-up houses in four versions of the format:

| Version | 300 elements, zipped | 3,000 elements, zipped |
|---|---|---|
| Every setting repeated on every element | 9.9 KB | 97 KB |
| **Only what differs, in millimetres (chosen)** | **6.7 KB** | **64 KB** |
| Only what differs, on the 1/240 mm grid | 7.1 KB | 68 KB |
| Packed binary | 4.2 KB | 28 KB |

Saving 300 elements took 1.5 ms, and opening them took 1 ms. Packed binary is smaller, but it saves only about 2.5 KB on a house and can't be read by me or AI.

### What the reference video adds
[The video](https://www.youtube.com/watch?v=RKDLJu9tV0Q) shows a desktop program turning 292 MB of IFC into 14 MB. Two of its ideas are used here: an own format instead of IFC as the working file, and coordinates rounded to a fixed step.

The rest isn't needed. The 1/240 mm grid exists so that inches and millimetres both fit exactly, and I work only in metric. Rounding to 0.1 mm is enough. In the test, a million small moves and back returned to exactly the same place.

A small file doesn't make drawing smooth, though. Smoothness comes from redrawing only what changed, and that has its own targets in section 9.

## 6. Google Drive is the project server

```text
My Drive/
  BIM Studio/
    library/     materials, composites, profiles, blocks, drawing styles
    recipes/     elements added by AI
    projects/
      Rumah A/
        Rumah A.denah
        backups/
        underlays/   scans, photos, PDFs
        pdf/         published sets, by date
```

- **Save on the computer first.** Every edit is kept immediately in the browser, then written to the Drive folder a few seconds after I stop. It keeps working offline.
- **Straight into the Drive folder.** My PC already shows Google Drive as a normal folder. The app asks for that folder once and saves there, with no Google sign-in. This must be tested at the start of Step 1.
- **Other computers.** A computer without Google Drive installed needs a Google sign-in. That is added when I need it.
- **No silent overwriting.** If the same project changed on two computers, the app keeps both versions and asks which one to continue.
- **Outside files.** Scans and photos are picked from the same folder.

It's designed for a laptop or desktop with a mouse and keyboard, and is installed as its own window so that Archicad shortcuts such as `Ctrl+T` work. Phones and touch aren't supported.

## 7. PDF is the product

Clients and contractors receive PDFs, so publishing belongs to the core.

- Sheets with my title block, drawing number, scale and revision
- Sharp vector lines at true scale, never screenshots
- One click publishes the whole set into the project's `pdf/` folder, with the date and revision in the name
- Text can be searched and copied

DXF and IFC come last, when someone asks for them.

## 8. Beautiful by default

**The interface**
- The canvas fills the screen. Two slim docks float over it: tools at the top, and story, scale, layers, drawing style and snapping at the bottom. Each one collapses to a small pill, and never by itself.
- The settings panel appears only when something is selected or a tool is active.
- 2D, 3D and isometric each have their own button, so I can switch in one click.
- One settings button holds the workspace, theme, units, background grid, and the 3D sky and ground.
- Smooth continuous corners, one typeface, one accent colour, light and dark themes.

**The drawing**
- Clear line hierarchy: heavy for cut, medium for edges, fine for surfaces and hatches.
- Solid or hatched poche, with hatches that stay correct at the printed scale.
- Optional soft shadows in plan.
- Furniture, trees and people that share one drawing style.
- Three starting styles: **DED hitam-putih**, **Presentasi** and **Sketsa**. Switching style changes the whole drawing at once.

## 9. Light by rule

These are targets to test at every step, not results. The reference project is a two-storey house with about 300 elements.

| Measure | Target |
|---|---|
| Download before I can draw | 150 KB compressed or less |
| Reopening on a computer I've used before | Under 1 second |
| Response to an edit | Within one frame (16 ms) |
| Work done while I'm not touching it | None |
| 3D, PDF and AI code | Downloaded only when used |

For comparison, the earlier prototype downloads about 320 KB before the first line can be drawn, and almost half of that is 3D code.

Every new code library has to earn its place. If a feature needs a heavy one, it loads only when that feature is used.

## 10. AI: edit the drawing, and add features

AI uses the same tools I do. It must be able to do everything I can do, and read everything I can see.

**Built for AI from the start.** My Archicad work with AI kept failing for the same reasons, so these are firm rules here:

- A command never depends on which view, story or window is open, and never waits on a dialog.
- A command says exactly what it created, changed or removed. If it fails, it says why and what would work.
- An edit changes only what it names. Moving a slab edge can't delete its holes.
- Settings explain themselves, with unit, range and an example. AI can say "opens into KM" instead of guessing a flag.
- AI can check its own work through a text summary, a plan image with element IDs, and a model check.
- Each new tool explains itself to AI automatically.

**Two ways in.** My own AI (Claude Code or Antigravity) connects to the open app on my computer, right after the wall works in Step 1. An "Ask AI" panel inside the app comes in Step 5.

**Edit the drawing.** I select something or draw a marquee, then ask. The AI answers with the same commands the toolbar uses, shown as a preview. I accept or reject it, and one undo removes it.

> "Make these three walls bata ringan 100 and move the door 200 to the left."

**Add a feature.** I describe something the app doesn't have. The AI writes a new recipe, shows it on a sample, and saves it to Drive when I approve. It then appears in my tool dock without a new release.

Likely first requests: kolom praktis, ring balok, kusen types, kuda-kuda, and RAB rows with my own prices. Ceiling, foundation and rebar get their own proper tools later.

Recipes run in a closed space. They can return shapes and numbers, but they can't reach the internet, my Drive or my keys.

## 11. Technical shape

```text
Browser app        TypeScript, Preact, Canvas 2D for plans
  core/            four base shapes, joints, snapping, modify tools, commands, undo
  recipes/         one file per element
  draw/            plan drawing and drawing styles
  file/            our format, computer storage, Google Drive
  publish/         sheets and PDF, loaded on demand
  view3d/          three.js, loaded on demand
  ai/              added in Step 5
```

- **One list of commands.** The toolbar, shortcuts and AI all use the same named commands, such as `wall.split` and `door.move`. Undo works the same for all of them.
- **The core never mentions an element by name.** If the word "wall" appears in `core/`, something was built in the wrong place.
- **Joints are calculated, never saved.** Moving a wall can't leave an old corner behind.
- **Holes are cut in the wall's own face.** This avoids a heavy 3D cutting library.
- **Borrow pieces, not engines.** For solved problems such as polygon cutting or roof geometry, look for a small open-source piece first.
- **A small private helper on Cloudflare arrives with AI in Step 5.** It holds the AI key, and keeps me signed in to Google on computers that need it.

## 12. Left out on purpose

- Help pages, tutorials, tips, welcome screens and sample projects
- Rendering, video, VR and heavy simulation such as airflow
- Phones, tablets and touch
- Sharing, comments, accounts and notifications
- Full MEP design and Revit files. Rainwater, electrical and a clash audit come later as [my own tools](design/future-tools.md)

## 13. Build order

The milestones, and how to continue after a pause, are in [milestones.md](milestones.md).

| Step | Result |
|---|---|
| **1. The wall** | One element, fully editable, seen in 2D, 3D and isometric, saved in our format |
| **2. Rooms** | A one-storey house that follows every change |
| **3. Documents** | A real PDF for a client |
| **4. Whole building** | Two storeys with a matching section and elevation |
| **5. AI inside the app** | An "Ask AI" panel for editing by request, then new elements by request |
| **6. Detail** | A full DED set, with RAB |
| **7. Last** | DXF and IFC export |

The full list of tools, and the ten-point test for each element, is in [essential-bim-tools.md](essential-bim-tools.md).

## 14. Brief for the coding agent

> Build a private, single-user BIM drawing app that runs in a desktop browser. Start from an empty folder and don't copy the earlier prototype's code. Read this document and `essential-bim-tools.md` first.
>
> Build only Step 1, the wall, then stop so I can try it. Define the four base shapes, the recipe format and the command list before drawing anything. Build the modify tools as shared tools, not as wall tools.
>
> At the end of the step, report the ten-point test and the section 9 measurements. If a choice makes the app heavier or an element less editable, tell me before making it. Don't add anything from section 12, and don't place sample objects in my drawing.

## 15. Still to decide

1. The file name ending. It is `.dbim` (decided 29 December 2026).
2. Which AI runs inside the app. This can wait until Step 5.

## References

- Rayon: https://www.rayon.design
- Synaps: https://synaps.app
- Archicad: the reference for behaviour and naming
- three.js: https://github.com/mrdoob/three.js
- BimCraft: https://github.com/getcadcraft/bimcraft (a place to look for single pieces such as sections and roofs)
- File-size ideas: https://www.youtube.com/watch?v=RKDLJu9tV0Q
