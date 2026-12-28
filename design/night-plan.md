# Build rules

For everyone who writes code in `app/`. The architecture is `architecture.md`, the types are `app/src/contracts.ts`, the look is `ui.md`, `tokens.css` and `ui-mock.html`, the settings are in `tool-trees.md`.

**The point is the tools, not a test object.** No sample project, no demo house, no seed drawing. The app starts empty. Every tool must work on anything the user draws. Tests use a few throwaway shapes inside the test file.

**Light**
- No packages beyond `app/package.json`. No new config files. No code for later features.
- Shortest clear code. No wrapper classes, no unused options, no commented-out code. One comment where a rule isn't obvious.
- `three` only inside `src/view3d/`, and that folder is loaded with a dynamic import.
- The first download must stay under 150 KB compressed.
- No timers or loops that keep running. Paint only when something changed.

**Snappy**
- Every click, key and view change answers in the same frame. Panels and lists appear at once; motion is 120 ms at most and never delays input.
- Pan and zoom stay under 16 ms per frame with 300 walls. While moving, repaint from cached paths; never recalculate the model.
- Zoom goes to the pointer. Wheel steps feel even. The canvas never jumps when a panel, dock or selection changes.
- The mouse never has to travel far: the tool, its settings and the tracker are where the hand already is. The last used settings stay.

**Easy to move around in**
- One click opens a saved view or a sheet from the View Map. `PageUp` and `PageDown` walk through them. `Backspace` with nothing selected goes back to where I was before.
- `F2`, `F3`, `F4` keep the place, the size and the selection. `Home` fits; with something selected it fits the selection.
- Double-click a view on a sheet opens it in the model; `Backspace` returns to the sheet.
- `Esc` always goes exactly one step back, and never loses work.

**Boundaries**
- Write only the files you were given. If a type in `contracts.ts` blocks you, don't edit it: use the smallest local workaround and report it.
- `core/`, `draw/` and `view3d/` never name an element. Modules never import each other.
- `ui/` changes the model only through commands.

**Testing: once, not in loops**
- One small test file per part, for behaviour that would be expensive to get wrong. Run it, fix, run again, done. No random-test marathons, no screenshots matrix.
- Type check with `npx tsc --noEmit -p .` in `app/`. Errors in other people's unfinished files aren't yours.
- Memory is low: never run more than one of tsc, vitest or a browser at once, and never leave a server running.
- Port 5173 belongs to another app. Never open or touch it. This app uses 5180.

**Left out for now:** AI tools and the live helper, pointing by meaning (`Where` accepts ids, parts and points only), `about.ts`, `golden.json`, the Drive folder, stories beyond one, sections, stairs, roofs.
