# T58 report: the material's score decides

- **Works:** where bodies overlap, the material with the higher priority (1 to 999, in the material list) keeps the place and the other is cut away. Plan, section, elevation, 3D, 3D cut and volumes all use the same result.
- **Same score:** drawn as one, no line between. Inside, the older element holds the shared part, so its volume counts once.
- **One exception to the bare rule:** something that ends within a layered floor is stopped by its structure. Otherwise a brick wall, or a beam, that ends level with the floor above would come out through the tiles, because both are stronger than tiles. A wall that goes on above the floor does go through.
- **Takes part:** wall, column, beam, slab, roof, shell, stair, railing and foundations (`cuts: true` in the module). Doors, windows, curtain walls, furniture and plants don't.
- **Priority by command:** `library.material` with `values: {priority}`, answered with a sentence when it is outside 1 to 999.
- **Seen in the app:** a column and a beam in a wall with a slab on top, in plan, section and Iso. Only tested: steel in concrete, a changed score, undo and redo, volumes. Not looked at: a roof on a gable wall, stairs, footings, PDF.
- **Speed:** 300 walls with 4 slabs, one edit about 4 ms in the test. Together with T62 and T63 the first download is 310.8 KB; this part added 2.9.
- **Limits:** only upright bodies are cut. Leaning columns and other free forms aren't cut and cut nothing in 3D; a section still sorts them by score. Two different materials with the same score keep a line between them in section. Areas of wall faces aren't reduced, only volumes. On other storeys' plans the lines aren't cut. With more than 150 cuts in one element it stays whole, so the app doesn't stand still.
- Full check: 371 of 372 pass. The one that fails is the known speed test with 40 columns and 40 beams (21 ms, asked 16).
- `contracts.ts`, only added: `cuts` on a module, `whole` on `Derived` (the body before it was cut, for the blue places).
