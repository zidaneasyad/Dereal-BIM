# Changes by Claude after the user's test (31 December)

Merge these before you go on.

- **Joints:** walls join only where a reference line ends on the other one (`landing` in `core/joint/nodes.ts`). A body that touches isn't a joint. Keep this rule.
- **Snapping:** level and plumb from the start point win over lines, alignments and points further than 0.6 of the catching distance (`find` in `core/tool/snap.ts`).
- **Cameras:** plan, 3D and isometric each keep their own camera (`setView` in `session.ts`). Don't pass `centre` when you only switch the view.
- **3D zoom** walks on ahead at the nearest distance (`zoomAt` in `view3d/orbit.ts`).
- **Slabs** are blank in plan. "As material" brings the pattern back.
- **Pipette** picks and draws at once. **Syringe** is a tool of its own.
- **Nine anchor points** for columns and beams (`NinePoints` in `ui/panel.tsx`). Beams got "middle".
- **Wall reference** is one row of pictures, as for slabs. Core only with a build-up of several layers.
- **Beams side by side** no longer cut each other back; only a crossing beam does (`trimEndDist` in `abilities/frame.ts`). Still without a test of its own: add one to `tests/t11-axes.test.ts`.

Known gap: the snapping order in 3D for points on bodies (`snapSolid`) doesn't prefer level and plumb yet. Do it together with "Snapping, the rest" in [D4-review.md](D4-review.md).
