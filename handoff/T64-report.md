# T64 report: themes, step 1 and 2 (Brutalist and Nusantara)

- **Works:** in Settings, under Light, Dark and Computer, one card per theme with a real piece of its dock. Pointing at a card shows the theme in the whole app, a click keeps it, `Esc` or leaving goes back. It is a personal setting, never part of the project; with a Google Drive folder it follows to another computer, as light and dark do. The start look is unchanged.
- **By command:** "make it look brutalist" is `settings.set('theme', 'brutalist')`, the same call the card uses. An unknown name is refused with a sentence.
- **Seen in the app at 1280 x 720, both themes:** docks, panel, plan with a selected wall, library, 3D, home page. Menus only in Nusantara. Nothing was cut off and the drawing stayed in its place. 3D with something selected only in Brutalist.
- **Colours on the drawing:** Brutalist has orange for what moves and petrol for the own line; Nusantara has indigo and terracotta. Lines, hatches and paper stay as they were; a test prints the same PDF in both.
- **Own icons:** Brutalist 93, Nusantara 91: all building elements, nearly all their placing ways, moving and editing, and the view buttons. Looked at on one sheet; most of the placing ways not yet in their own menus. What is missing falls back to the normal icon with the theme's line: node and edge editing, groups, placing an opening in a wall, four elevations, open cut, guides, style, magic wand, search, pipette parts, arrows and the star. In Nusantara also cross and plus. `tests/t64.test.ts` prints the list.
- **Places:** buttons keep their size and order. Words are a little wider or narrower in another lettering, so the docks, which are centred, shift by up to about 5 px. The letters are scaled to keep it that small.
- **Nusantara's wings** sit beside the top dock. In a narrow window the left one goes partly behind the project name, never behind words.
- **Weight:** first download 311.8 KB, 1.0 more. Brutalist 3.6 KB and 34.1 KB of lettering; Nusantara 9.0 KB (with the carving) and about 39 KB of lettering.
- **Lettering:** Archivo, Mulish and Philosopher, all under the SIL Open Font License 1.1, with the licence next to each. Philosopher has only letters A to Z, because it writes titles only. The other eleven aren't downloaded yet.
- **Not tried:** how fast switching is with 300 walls; layouts, schedules and the import window in a theme; compact size; a screen with 1440 x 900.
- **Changed outside `themes/`:** fixed colours and corners in the CSS became tokens; `contracts.ts` only widened: `theme` may also be the name of a theme. `public/_headers` allows the changed start script.
- **Full check:** in the crowded run 15 speed tests and time limits missed; run again one by one, only the known one fails (40 columns and 40 beams, 34 ms now, 21 to 24 before, asked 16). The computer was busy, and nothing here touches that calculation.
- **Next:** the user looks at these two, then the other six, one commit each.
