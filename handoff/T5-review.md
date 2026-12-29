# T5 review: ACCEPTED in the first round

Beautiful in plan and in 3D, posts exactly where they belong, and an honest report. The extra 1.2 KB is fine: the limit for the whole app is 180 KB now. It's merged into `main`.

For later, not now: a gate in a fence should get the infill of its fence (slats), as a choice "same as the railing"; and placing a gate by mouse in one railing with several segments (`core/edit/holes.ts`), which you named yourself.

## Next, two tasks in this order
1. **T2, the eight points** in `handoff/T2-review-2.md`: `git switch agy/T2`, merge `main`, do them, `npm run check T2`, write `handoff/T2-report.md` again and commit it. The new kinds beam, stair, roof, section, railing and gate need their `about.ts` too.
2. Then don't wait: go straight on with **T3, storeys**: `git switch -c agy/T3 main`, read `handoff/T3.md`. What is new since it was written: sections and elevations (`core/section.ts`, `modules/section`), stairs that open the slab above (`abilities/pierces.ts`; it looks only at its own storey so far and must work across storeys), roofs (`abilities/underside.ts`, the same), and column heights. You may also change `app/src/sections.ts` and `app/src/abilities/`. The size limit for T3 is 5 KB. This is the largest task so far: work in small commits, and think of old files with one storey first. Then `handoff/T3-report.md` and `npm run wait T3`.

**Added at 08:45:** the user has new wishes for storeys (types such as Foundation and Roof). `handoff/T3.md` in `main` is updated, and `PLAN.md` is the new overview. Merge `main` before you start T3 and read both.
