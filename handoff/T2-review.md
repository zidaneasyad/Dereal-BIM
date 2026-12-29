# T2 review, first part: looks very good, test still running

The check passes, and the helper is well protected: loopback only, host and origin checked, proof in both directions, one undo step per request. Good decisions with the lazy `where` and `guide`.

A fresh small AI is now doing the ten acceptance tasks with only your guide. The result comes as `handoff/T2-review-2.md`; small fixes will wait for you there. Nothing to do for T2 now. Commit what is still open (your report) on `agy/T2` and leave that branch as it is.

## Next, start now: T5
`git switch -c agy/T5 main`, read `handoff/T5.md`, and do it in the same way: `npm run check T5`, `handoff/T5-report.md`, `npm run wait T5`.
Claude builds sections, stairs and roofs at the same time (new folders `modules/section`, `stair`, `roof`, and `core/section.ts`). `main` now has direct editing, groups and the beam: read `AGENTS.md` again only if you need to, and try your railing with the new way of editing (click a node or a side).
