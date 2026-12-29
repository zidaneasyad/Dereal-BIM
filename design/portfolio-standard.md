# Portfolio standard: from BIM Studio to dereal.cc

Idea of 29 December, **not in the queue**. The user wants work to go from the app into their portfolio by itself, so that it sits among the other projects without a seam. This is version 1 of the standard, a proposal until the user agrees.

The portfolio already has rules: `CONTENT_GUIDE.md`, one list `projects` in `content/site-content.js`, pictures in `img/`, and `scripts/check-content.py`. **This standard fills those same slots. It never makes a second kind of project.** Work from Archicad, Rhino or by hand uses it too: the app is only one that can fill it in.

## One project is one folder
`DBIM/Portfolio/<id>/` in the user's Drive: `project.json` and the pictures. `id` is lowercase with hyphens and never changes once published.

### Words: `project.json`
| Field | Rule | Filled by |
|---|---|---|
| `standard` | `1` | App |
| `id`, `name` | Name: a short sentence with an idea, as the others have. Not "House for Mr X" | User |
| `line` | At most 180 characters. What it is and the one thing to remember | User |
| `more` | Two to four sentences | User |
| `facts` | Exactly these, in this order: Place, Size, Finished | Size from the rooms, year from the project, the user can change both |
| `alt` | One plain sentence: what the hero picture shows | User |
| `credit` | Who made what, when it wasn't all the user | User |
| `source` | App and version, date. Not shown | App |

English, like the rest of the site. The app never invents a text. An AI may suggest one, the user approves it.

### Pictures
| Slot | File | Size | What it is |
|---|---|---|---|
| Hero | `<id>.jpg` | 1500 x 1000 | Perspective at eye height, low warm sun |
| Hero drawn | `<id>-drawn.webp` | the same | The same camera as lines |
| Model | `<id>-model.webp` | 1500 x 1133 | From high above and slanted, on its site |
| Plan | `<id>-plan.webp` | the same | The same camera, cut open above the main floor |
| Tries | `<id>-tries.webp` | 1700 x 391 | Four to six variants in a row. Optional |
| Tries drawn | `<id>-tries-drawn.webp` | the same | The same as lines. Optional |

- **A pair has one camera, to the pixel.** The site fades from one to the other under the pointer, so any shift shows.
- Drawn: ground `#0c2c2f`, lines `#fff1d6`. Cut heavy and filled, edges thin, surfaces finest, shade as hatching. No text, no dimensions.
- Lit: sun low from one side, long shadows, ochre ground, warm white building. No logos, no readable faces.
- At most 1.5 MB each.
- **The hero may come from elsewhere,** such as a render made from the app's camera. The app then offers that camera's picture as the base, and checks that size and framing fit.

## What the app does
1. **"Portfolio" in the navigator,** beside Layouts. Two cameras are chosen there: hero and model. A cut height for the plan.
2. The drawing style "Portfolio, dark" and the light "Portfolio, warm" make the pictures. Nobody sets colours by hand.
3. A live preview as a card and as an open project, with the hover from picture to drawing.
4. What is missing is one plain sentence each: "The line is 12 characters too long."
5. **"Prepare" writes the folder.** Changed the model? The pictures are marked old, and one click makes them again from the same cameras.

These are pictures on purpose: a website needs them. On layouts a drawing stays lines and fills.

## Automatic, with one yes
What is automatic: pictures, sizes, area, checks, place in the list, upload. **What never is: the decision that the world may see it.** Every publishing and every update has one button, with a preview of exactly what goes out.

| Step | How | When |
|---|---|---|
| 1 | The app writes the folder. Antigravity runs one script in the portfolio that checks the folder, copies it in and publishes | First |
| 2 | The button in the app does it: a small private service on the user's Cloudflare takes the folder, behind the same login | When step 1 has worked for a few projects |

Step 2 brings the first server code and a key with it. The key stays at Cloudflare, never in the app.

`dereal.cc` can only take what stands in the folder. It never reads a `.dbim` file, and BIM Studio stays behind its login.

## Before it's public
- Never by itself in a picture or a text: client's name, street address, coordinates, cost, neighbours, file names, other projects. Place is a town or region.
- Hidden data in pictures is taken out: camera, date, location.
- One tick by the user: "I may show this" (client, employer, co-authors). Without it there's no button.
- "Take it down" is as easy as publishing. What others have saved stays with them: the app says so once.

## Changes needed in the portfolio
1. One JSON file for each project beside `site-content.js`, put together by a script before publishing. Then nothing edits a hand-written file automatically.
2. `check-content.py` also checks: exact size for each slot, `facts`, `alt`, no hidden data.
3. `credit` in the project room.
4. The first real projects take the place of the five placeholder projects. Those five stand on fixed ground in the landscape made for their shapes: look first at what a real one looks like there. Numbers 6 and on make their own ground.

Keep a copy of the site before the first automatic change.

## Good when
- Between two older projects nobody can say which one came from the app.
- From "Prepare" to online takes under five minutes, of which the user writes text for most.
- Changing a wall and publishing again gives the same cameras and the same framing.

## Questions for the user
1. Is this the look for all your work, also Biak and older renders, or may a project keep its own colours?
2. Are the texts in English only, or Indonesian too?
3. Which work first? That is the test of the standard, before anything is built.

## Doors to keep open now
Saved 3D views keep their exact camera and cut. A drawing style can have a dark ground. Line drawings from 3D (T38) take any size and give their lines before they become a PDF.
