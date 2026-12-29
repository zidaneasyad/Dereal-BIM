# The standard Claude reviews against

The user asked for this: Antigravity builds everything, Claude compares the result with what it expected. The expectation is written **before** you start, in "What Claude will do" of every task. Claude walks through exactly those steps. When what happens is different, it goes back.

## Six questions, each needs a yes

1. **Is it right?** The numbers in the task come out exactly. Plan, section, 3D, layout and PDF agree.
2. **Can I change it afterwards?** Everything new can be selected, moved, copied, changed in every setting, grouped, undone and saved, and is the same after reopening. The user's old complaint was "it fell short when I asked to modify or improve something". This is the first thing Claude tries.
3. **Do the neighbours follow?** Change what it depends on, in this order: wall, storey height, composite, delete. Nothing disappears or stays behind silently.
4. **Does it answer at once?** Same frame. The preview is the result. Nothing jumps.
5. **Does it look like one app?** Put your screenshot beside an older part of the app. Same spacing, type, line weights, radius. When yours has more borders, words, colours or buttons, take away until it doesn't.

6. **Is it satisfying to use?** Part C of [T33.md](T33.md): nothing hidden, the next step one click away, a small sign for every action, everything can be undone. The user finds it without being told.

## Before you hand in: be your own Claude

1. Do every step of "What Claude will do" yourself, on port 5181, with real mouse and keys. Not in a test, not by calling a command from the console.
2. Then spend a while trying to break it: undo in the middle, `Esc` at every step, several selected, a locked layer, a curved wall, a second storey, an old file, dark theme, 1280 x 720.
3. Fix what you find. A known fault you hand in without naming is worse than an unfinished point you name.

## The report, `handoff/<task>-report.md`, one page

1. A table with every step of "What Claude will do": **expected, what I got, screenshot**.
2. What I tried to break, and what broke and is fixed.
3. What I didn't try, or what is still weak. Plain words. An empty list isn't believed.
4. What I changed in `contracts.ts`, and the first download before and after.
5. "If I were Claude, I would reject this for:" and one honest answer.

**Screenshots** go in `handoff/shots/<task>/`, named `1-....png` after the step. Git ignores that folder; Claude reads it there. At least one with both themes and one at 1280 x 720 when the task touches the screen.

## What the three results mean

- **Accepted:** Claude merges it.
- **Accepted with points:** merged, and the points come first in your next task.
- **Rejected:** a numbered list. After two rejected rounds the task is cut smaller.
