# T38 plan — 3D on a layout as vector lines and fills

## Stored
- `ViewRecord` gains optional fields only: `look3d?: 'lines' | 'white' | 'colour' | 'shaded'`, `pattern3d?: boolean`, `cut3d?: { kind: 'off' } | { kind: 'story'; story: Id } | { kind: 'section'; section: Id } | { kind: 'z'; z: Mm }`.
- Linked 3D-doc dimensions store `PartRef` + 3D anchor metadata (`{ v3: 'end', end?, z }`) inside existing dimension link `on`, with `story` pointing to the saved `ViewRecord` id.
- No raster image is ever stored or generated for 3D or isometric views.

## Calculated
- `app/src/core/hidden.ts` (pure TS, no three.js, no DOM, no element names): takes `HiddenSolid[]`, `HiddenCamera` (`'iso' | '3d'`, reusing `axes()` from `view3d/orbit.ts`), and `HiddenOptions` (`cut`, `faces`, `tol = 0.02` mm); returns `HiddenDrawing` (`lines` with `el`, `layer`, `kind: 'silhouette' | 'edge' | 'cut'`, paper endpoints and 3D endpoints; `faces` sorted back-to-front with `mat`, `cut`, `tone: 0 | 1 | 2`, and screen-space depth plane).
- Perspective clips against the near plane before projecting and compares exact linear `1/depth` (`-1 / depth`).
- Curved faces emit `'silhouette'` only; coplanar flush same-material seams cancel; uniform 2D grid bounds edge clipping and intersecting-face splitting so 300 walls with openings stay under 2 seconds.
- `app/src/core/hidden.worker.ts` runs `computeHidden` off the main thread. `app/src/sheet/hidden-doc.ts` caches results keyed by model rev, camera, scale, frame size, style, look, pattern, and cut (excluding frame position `at` and zoom).

## Removed
- `snapshot` from `view3d/scene.ts` and `view3d/index.ts`.
- `shot` from `sheet/view.ts` and `greyPicture` / 200 dpi JPEG path from `sheet/publish.ts`.
- `image` op remains only for master logos.

## Follows & UI
- Model edits, layer combination changes, and view camera/cut/look changes invalidate the cache key; frame slides and zooms reuse the cached ops.
- Isometric views keep true scale and scale bar; perspective views show size only.
- `NavSettings` (`ViewSettings`) adds Looks thumbnails, Pattern switch, and Cut open controls.
- Saved 3D/iso views opened from a layout allow placing linked true-length dimensions, texts, and lines on top while the live 3D view stays unchanged.
