# T66 report: Surprise me, motion and the pixel light

## What works

- **Theme row:** Light, Dark, Surprise me. The computer's theme no longer counts anywhere. Surprise me wears another style at every start and every click, never the same twice in a row. The style for the next start is chosen beforehand. Who had the computer's theme gets Light.
- **Motion:** buttons sink, the mark slides in docks and choices, switches, panels and sections open and close, digits roll to a number that came from elsewhere (undo), a new theme from the row crosses the window. Picking a style card changes at once, because pointing at it shows it already.
- **Pixel light** beside the project name: eyes follow the pointer, blink, sleep after 12 seconds. Wall, column, door, window, beam, slab, roof, stair, zone, object and measure have a picture. Also: length of what I pick, new height, 2D, 3D, Iso, zoom, sun and moon, saving, publishing, a problem, and the easter eggs (temple at each eighth column, five taps, smiling eyes, SLEEP? at night).
- **Settings, Motion:** Motion on or off; Pixel light Alive, Quiet or Off. "Reduce motion" in Windows counts as off. Motion off also takes the light away.
- **Nothing keeps running:** counted in the app, asleep for 8 seconds: 0 timers, 0 frames. About 14 seconds after falling asleep a little walker passes once, as on the test page; after that it is still. A test guards it.
- **It never covers anything:** the light has a place of its own and the top dock moves over for it. If the whole dock doesn't fit beside it, the light goes away. At 1280 wide it just fits; in Nusantara it needs more, because of the wings.
- **Weight:** first download 314.0 KB, 2.1 more than after part A (6 allowed). The light loads on its own after that.

## The tools are not touched

Motion listens and draws. Nothing changed in `app/src/core/`, `app/src/file/`, `app/src/view3d/` or `app/src/modules/`. The pictures are in one file, `app/src/ui/light-pictures.ts`, by the element a tool makes. What the light and the moving parts do with a change is caught, so a fault there is written to the console and never reaches a tool.

## Left out

- **The turn from 2D to 3D and Iso (B2)**, because it touches the view code. It was built and measured with 311 walls: 1 to 4 ms per step without the lines over the picture, so it would stay smooth. It is kept as a patch, not in this branch.
- Part C (glow, lit edges, AI card): no code, as asked.

## Seen in the app

Light, Dark, Brutalist and Nusantara at 1440 x 900; Light also at 1280 x 720. Tools, one wall picked, height changed and undone, 2D to 3D and back, save, sleep, waking up, four sheets published (the download itself held back), Quiet, Off, Motion off, five taps.

## Not tried

- **The percentage while publishing:** four empty sheets were done before it could be seen. With one sheet there is no number, only a moving light.
- The red "!" for a problem, the temple and SLEEP? were not seen in the app.
- How smooth it feels: the test window drew only about 15 pictures a second. Please judge that on a normal screen.
- Windows' own "reduce motion" switch, compact size, and each tool picture one by one.

## Checks

- Full check: types and build pass. Of the tests only the known speed test fails (40 columns and 40 beams, 19 ms, asked 16). The check also lists every changed file as "outside the task", because T66.md has no list of files.
- New tests: never the same style twice, stored computer theme becomes Light, the light comes to rest.

## Changed files since c97a433

```
 app/src/contracts.ts              |   7 ++-
 app/src/draw/canvas.ts            |   2 -
 app/src/settings/settings.ts      |   4 +-
 app/src/sheet/canvas.ts           |   1 -
 app/src/sheet/publish.ts          |  10 +++-
 app/src/themes/now.ts             |  41 ++++++++++---
 app/src/themes/nusantara/index.ts |   2 +-
 app/src/ui/app.css                |  28 +++++++--
 app/src/ui/docks.tsx              |  32 ++++++----
 app/src/ui/fields.tsx             | 222 ++++++++++++++++++++++++++++++++++----------------------------------
 app/src/ui/keys.tsx               |   4 +-
 app/src/ui/later.ts               |   1 +
 app/src/ui/light-pictures.ts      |  19 ++++++
 app/src/ui/light.tsx              | 103 ++++++++++++++++++++++++++++++++
 app/src/ui/motion.ts              |  89 +++++++++++++++++++++++++++
 app/src/ui/panel.tsx              |   6 +-
 app/src/ui/pixels.ts              | 120 +++++++++++++++++++++++++++++++++++++
 app/src/ui/screen.tsx             |   7 ++-
 app/src/ui/settings.tsx           |  12 +++-
 app/src/ui/sheet.tsx              |   7 ++-
 app/src/ui/state.tsx              |   6 +-
 app/src/ui/tokens.css             |  54 +----------------
 app/tests/t64.test.ts             |   2 +-
 app/tests/t66.test.ts             |  39 ++++++++++++
 design/ui.md                      |  10 +++-
 25 files changed, 612 insertions(+), 216 deletions(-)
```

Files outside `app/src/ui/` and `app/src/themes/`:

- `app/src/contracts.ts`: only added: the word `surprise` for the theme, and the two settings of Motion.
- `app/src/settings/settings.ts`: the same three settings with their start values. No setting of an element.
- `app/src/draw/canvas.ts`, `app/src/sheet/canvas.ts` (part A): no longer listen to the computer's theme.
- `app/src/sheet/publish.ts`: says after each sheet how far it is, with a pause of a moment so the window can show it. Only when several sheets are published; the PDF is made as before.
- `app/tests/t64.test.ts`, `app/tests/t66.test.ts`: tests.
- `design/ui.md`: the rules for motion and the light.
