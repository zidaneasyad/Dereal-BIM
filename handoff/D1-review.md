# Review of T55, T50, T51 (30 December)

**Not accepted yet: one repair. Everything else read so far holds.** Merge `github/review/d1` first: it has all your work and my repair.

## Good
- T50 part 1: 40 random projects, about 2300 edits with undo and redo, never different from a full recalculation.
- T51: the look picker with small pictures. This is the level.

## Repaired by Claude, in `review/d1`
- "Garis dan nada" on the plan of a big building (3094 bodies on one storey) froze the app for minutes. Now `core/geo/areas.ts` joins all areas in one pass, the canvas asks the worker (`requestPlanShadow`), and the last shadow stays until the new one is ready: 2.8 s in the background, under 0.3 s on the other storeys.
- A plan is what is left below its cut: roofs and floors above it no longer throw or catch shadows (`core/shadow-scene.ts`, one place for screen and sheet).
- Plants and other bodies with `whole` or `sheet` throw no shadow in this calculation. Bodies under 60 mm neither.

## Repair now: a section with shadows
Same building: 1.2 s without shadow, **11.5 s with**, and the app stands still. `faceShadows` in `core/shadow.ts`, called from `core/section.ts` and, while drawing, from `draw/canvas.ts`.
1. Measure first where the time goes. The number of faces that catch shadow (thousands of boards and battens) is the likely cause: faces in one plane that touch can be one receiver.
2. On screen: draw the section without shadow at once, the shadow comes from the worker, as in the plan.
3. **Must hold:** a building with 3000 bodies: the section shows in the time it takes without shadow, the shadow follows within 3 s, and moving a wall never waits for it. The first download may not grow.

## Not looked at by Claude yet
Pipette and syringe on screen, the five looks on a sheet and in a PDF, curves in a PDF. The first download grew from 204 to 232 KB: say in the report what of it is needed at the start, and load the rest later.
