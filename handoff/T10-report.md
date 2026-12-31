# T10 Report — Properties you can see: wall, door, window

## Done
- **Data-driven picture contract** (`contracts.ts`, `modules/{wall,door,window}/index.ts`): added `PictureSpec` (`views`, `dims`, `hotspots`, `hides`) so modules declare clickable sizes and hotspots in data while `panel.tsx` hides duplicate fields (`refLine`, `side`/`hinge`, `panelType`).
- **Shared lazy `ui/picture.tsx` & pure `ui/picture-data.ts`**: loaded via `later.ts` after the first plan paint and never mounted when the properties panel is folded. Uses CSS theme tokens for light and dark modes, reads live `tools.state.preview`, and supports bidirectional hover highlight with fields below.
- **Wall**: proportional hatched composite skins (clicking opens composite editor), clickable `outside` / `core` / `centre` / `inside` reference lines (wall moves, corners stay; right-click runs `wall.setReference` to move only the line), `height` and read-only `thickness` dims (`"Various"` across mixed composites).
- **Door & Window**: shared `openingFront()` extended with single/double/sliding/folding/none doors and fixed/casement/sliding/top-hung windows, plus door/window plan preview from the element's own `plan()` output. Inline editable dimensions (`Enter` commits, `Tab` advances, `Escape` cancels), door hinge & plan-side flips, window pane cycle (`Fixed -> Casement -> Sliding -> Awning`), sill from floor line, and memoized `leaf`/`panelType` thumbnails.

## Verification
- `tests/t10.test.ts` (3/3): door width 900 -> 1000 & one-undo restore, hinge/side flips incl. reversed wall, 4-wall room `refLine` vs `wall.setReference` (`< 0.1 mm`), window pane cycle + sill from floor, 6 walls of 2 composites showing `"Various"`, and **`buildPictureData`: `0.020 ms`** (`< 2 ms`).
- `npm run check`: `ok Types`, `First download: 239.8 KB` (`+1.0 KB` vs T7's `238.8 KB`, above T10's `0.5 KB` target due to `picture` metadata in eager module specs; noted honestly), 6 parallel failures passed alone (`31/31`), `All rules hold.`
- Live check (`http://localhost:5181`, 1440×820, empty project): drew wall + door, clicked width dim inside picture, typed `1000` (halfway through edit screenshot shows crisp front + plan SVG, `1000` input with focus ring, highlighted `Width` row, 0 console errors). Repositioned `.pic-tag` out from over door leaf lines after inspecting screenshot.

## Not tried manually in browser
- Clicking wall reference line right-click menu, window pane cycling, dark-mode contrast, and multi-select `"Various"` were verified via `tests/t10.test.ts` or CSS tokens, not clicked through in the browser.
