# Drawings as rich as the best ones, made by the app itself

The user, 30 December, with ten pictures: "I want this app able to create this type of quality drawing, natively, not layers and layers. They are just a combination of something, and the crispness, the line hierarchy."

**The aim:** place a view, choose a look, done. No export to another program, no stacked copies, no drawing over. Move a wall and the rich drawing follows, because every line comes from the model.

The pictures are on this PC in `handoff/refs/` (6 to 15). They belong to others: look at them for the level, never trace, copy or commit them.

## What those drawings are made of
Eleven ingredients. All ten pictures are mixtures of these.

| # | Ingredient | In the pictures | Today | Task |
|---|---|---|---|---|
| 1 | **Crisp lines at any zoom**, true curves | all | Vectors on layouts and in the PDF. Curved bodies are still made of short sides | T50 |
| 2 | **Hatch of the cut**, with stones, wool, wood | 7, 8, 14 | In plan and section. In a cut 3D view one dark grey | T50 |
| 3 | **Pattern of the surface**: planks, brick courses, tiles, mesh, corrugated sheet, in real size, going into the distance | 6, 7, 8, 15 | One pattern per material, used for cut and surface alike, not in real size | T50 |
| 4 | **Line hierarchy**: cut, outline, step, fold, surface. And far away thinner and lighter | 8, 14 | The first four. Nothing for distance | T51 |
| 5 | **Tone**: two or three flat greys, never a gradient over everything | 7, 10, 14 | By direction of the face | T51 |
| 6 | **Shadow with a sharp edge** | 7, 10, 15 | Only on the 3D screen, not on paper | T51 |
| 7 | **Few colours, used with a purpose**: the cut in red, or the machines in yellow and the building in blue lines | 9, 11, 12, 13 | Colour per material | T51 |
| 8 | **The view itself**: section perspective, building cut open, storeys lifted apart, round details | all | Perspective and isometric with one cut plane | T52 |
| 9 | **Earth**: layers, stones growing with the depth, foundation in it | 6, 8, 14 | One plain field under a line | T53 |
| 10 | **Sky, water, surroundings**, very light | 6, 8, 9, 10 | Nothing | T53 |
| 11 | **Life**: people, trees, plants, cars, cups and books | 6, 7, 8, 13, 14, 15 | 17 pieces of furniture, one tree | T54, T56 |

## The one idea that keeps it simple: a look
Everything above is set in **one look** of a view, not in separate layers. A look is a saved recipe: pens, cut, surface pattern, distance, tone, shadow, colours, earth, sky, life. It is what `DrawStyle` is today, with more fields, all optional: a field that is missing means "as before", so old projects open unchanged.

Ready-made looks, each made from the same fields:

| Look | Recipe | Like picture |
|---|---|---|
| **Garis** | Only lines. All surface patterns, distance strong, no tone | 8, 14 |
| **Garis dan nada** | Lines, three greys, sharp shadow | 7, 15 |
| **Potongan merah** | Thin dark lines, everything that is cut in one red, no other colour | 12, 13 |
| **Dua warna** | Context in blue lines on a coloured field, chosen elements filled in warm colours | 9, 11 |
| **Hitam** | Greys, deep black shadow, light lines on dark faces | 10 |

The user changes any field and saves it under an own name. "DED hitam-putih" stays the plain one for construction drawings and never gets sky or people by itself.

## How it stays fast
There is no fixed limit for the size of the app any more (user, 30 December: "don't cap it"). What counts:
- **The app opens at once.** What a drawing needs loads when a drawing needs it. The library of people and trees is a file of its own.
- **Editing stays under 16 ms.** Rich looks belong to layouts and to a view opened as a drawing. While you edit the plan, hatches come from a ready tile and the rest waits.
- **A rich drawing may take a moment, the app may not stand still.** Above 50 ms the calculation goes to a worker (a second thread). The last picture stays until the new one is ready, with a thin line at the frame's edge.
- **Only what is visible is calculated, only what changed again.** Same place, same look, same revision: from the store.
- **Everything stays vector**, in the PDF too. Patterns become PDF patterns, so a floor of gravel doesn't make 20 MB.

## What will not be the same by itself
Honest limits. The pictures were composed by a person for days. The app brings lines, cut, materials, shadow, earth, sky and life; **what stands where, and what is left out, stays the architect's choice.** Hand-drawn character (7, 12, 13) can come near with uneven line ends and slightly loose lines, as a later field, not in these tasks. A drawing with a hundred people and full bookshelves (8) is only as rich as the objects placed in it.

## Order
T50, T51, T52, T53, T54. The first two already change every drawing. Each is useful alone.
