# T38 report

## Works and tested
- Pure `core/hidden.ts` + `core/hidden.worker.ts`: cube gives 9 equal-length edges and 3 shaded faces; back cube stops at front silhouette; perspective clips the near plane and compares linear `1/depth`; curved prism shows silhouette only; touching coplanar same-material solids suppress flush seams; horizontal cut `z = 1200` emits cut cap + cut lines; `4000 mm` axis at `1:100` isometric matches `sqrt(2/3) * 4000 / 100`.
- 300 walls + 60 windows hidden-line run: `1118.6 ms` (`4230 lines, 5100 faces`, budget `< 2000 ms`).
- Layouts & PDF (`sheet/hidden-doc.ts`, `sheet/view.ts`, `sheet/publish.ts`, `sheet/canvas.ts`): vector lines and fills only, zero `/Subtype /Image` in exported PDF (`< 2 MB`), cache key ignores frame `at` and zoom, window move invalidates ops, Iso shows `1:100` caption and scale bar while perspective shows neither; `snapshot`, `shot`, and `greyPicture` removed.
- Linked true-length isometric dimension (`modules/dimension/index.ts`): `4000 mm` wall reads `4000`, stretches to `5200 mm` and updates to `5200`.
- `tests/t38.test.ts` (9/9) and `npm run check` pass (`ok Types`, `First download: 184.9 of 188 KB` — `+1.0 KB` from linked 3D-doc dimensions in `dimension/index.ts` and `github/cloud` merge, `Tests again, alone 22/22`, `All rules hold.`).

## Seen in the app (port 5181, empty project)
- `Isometrik 1` sent to A3 layout `A-101` renders as crisp shaded vector lines and fills with `1:50` caption and scale bar, zero raster images, zero console errors.
- Navigator `Saved views` settings show `Scale`, `Looks` (4 cube thumbnails), `Pattern`, and `Cut` (`Off / Storey / Line / Height`).
- Minor visual note: faint vertical coplanar split lines appear above/below the window opening where the wall splits into separate prisms of the same element.

## Not tried
- Interactive annotation drawing directly on a 3D/iso view opened from layout, browser-side PDF download inspection, and DXF/DWG export (awaits T14).
