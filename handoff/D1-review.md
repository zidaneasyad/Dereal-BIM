# Review of T55, T50, T51 (30 December)

**The repair is done by Claude, in `review/d1`. Nothing for Antigravity to do here.**

## Good
- T50 part 1: 40 random projects, about 2300 edits with undo and redo, never different from a full recalculation.
- T51: the look picker with small pictures. This is the level.

## Repaired by Claude, in `review/d1`
- "Garis dan nada" on the plan of a big building (3094 bodies on one storey) froze the app for minutes. Now `core/geo/areas.ts` joins all areas in one pass, the canvas asks the worker (`requestPlanShadow`), and the last shadow stays until the new one is ready: 2.8 s in the background, under 0.3 s on the other storeys.
- A plan is what is left below its cut: roofs and floors above it no longer throw or catch shadows (`core/shadow-scene.ts`, one place for screen and sheet).
- Plants and other bodies with `whole` or `sheet` throw no shadow in this calculation. Bodies under 60 mm neither.

## Repaired: a section with shadows
Same building, 3000 bodies: the section opens in 61 ms when it was shown before, its shadow follows by itself. The calculation went from 8.9 to 2.9 s: `bunched` in `core/geo/areas.ts` joins neighbouring shadows in small bunches first. It starts half a second after the last change. **Still open:** it runs in the page, not in the worker, so on a building this big the app stands still once for about 2 s after an edit in a section with shadows.

## Not looked at by Claude yet
Pipette and syringe on screen, the five looks on a sheet and in a PDF, curves in a PDF. The first download grew from 204 to 232 KB: say in the report what of it is needed at the start, and load the rest later.
