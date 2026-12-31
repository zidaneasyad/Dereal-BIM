# Review of "Walls up to this roof" and T11, parts 1 and 2 (31 December)

**Accepted on the check and the reports.** Claude didn't try them on screen: columns and beams on axes, beam ends, the roof button. Part 3 of T11, railing on stairs, is still to do.

## New from Claude
- **Snapping while editing.** An element that was being edited, and everything that followed it, was ignored whole. A roof with its walls had nothing left to snap to. Now only what really moves is ignored: `stillOf` in `core/tool/snap.ts` (plan), `stays` in `view3d/scene.ts` (3D), test in `tests/still.test.ts`.
- **Icon and logo:** `app/public/icon.svg` and `logo.svg`. Only these two files hold the drawing. The logo takes the colour of the text. Don't redraw or copy them elsewhere.
- **One address for the user:** `http://localhost:5190` shows whichever of our two builds is newest. `npm run check` or `npm run build` is enough to publish there. Never build something broken as your last step.

## Do now
1. **Snapping, the rest.** Try every edit with other elements near: move, copy, rotate, mirror, stretch of a corner, an edge and a height, offset, trim, split, roof nodes and horns, stairs, openings. In plan, section and 3D. Every corner, middle, line and side of everything that stays still must be caught. In a section, `look.within` in `scanAll` still ignores edited elements whole. Repair what fails, with one line each in the report.
2. T11 part 3, railing on stairs.
