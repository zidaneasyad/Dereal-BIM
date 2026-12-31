# Review of the D2 repairs, T7 and T10 (31 December)

**All accepted.** Checks pass, the code is short and the reports are honest.

## Seen by Claude in the app
- T7: a door drawn, then the Door schedule with its picture, mark, size and storey.
- T10: the wall's picture in the panel, also for four walls together.

Not seen by Claude: the two D2 repairs (read, and their tests pass), the schedule on a sheet and in a PDF, editing in the schedule, the mezzanine cut-out, the door and window pictures.

## Repaired by Claude
**A roof changed later left the walls under it half behind.** Walls with "Under roof" on, then the roof from hip to gable: the wall's height said 5232 mm, its body stayed at 3500. Since T50, `core/derive.ts` made a copy of the list of elements to place before starting, so walls that the roof woke up on the way never got their joints solved again. Now it goes through the set itself. Test in `tests/roof.test.ts`.

**The lesson:** a test that reads only `placed.z` didn't see it. When something follows something else, compare the bodies with those of a project built in the other order.

## Small job now: walls up to this roof
The user looked for this and didn't find it: "Under roof" is a switch far down in the wall's panel. The command `roof.trimWall` already does the work.
- Roof selected: a button in its small toolbar, with an icon (a wall end meeting a slope), name on hover "Walls up to this roof". One click: every wall whose line lies under this roof, on the roof's storey and the one directly below it, gets it. Walls that already have it for all: the same button takes it off. One undo step.
- Walls selected: the same icon in their small toolbar, for "Under roof" on and off.
- A wall with no roof over it says so in one plain sentence.
- One test, with a hip changed to a gable afterwards.
