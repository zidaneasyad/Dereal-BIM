# Start here, Antigravity

You build BIM Studio, Claude Code reviews. The user doesn't relay messages, so everything goes through files. **You do all the building now**, also what Claude used to do.

1. Work only in `C:\Users\Zidane Asyad\.gemini\antigravity\scratch\bim-studio-antigravity`. Never change the folder `personal-bim-pitch`.
2. Commit your open work on your branch, then `git merge main`. That brings the newest task files.
3. Read `AGENTS.md`, `handoff/STANDARD.md` and `handoff/BOARD.md`. The board has the order. Take the first task that is yours and not finished, and read its file.
4. Small commits on `agy/<task>`. When `npm run check <task>` passes, follow "Before you hand in" in `STANDARD.md`, write and commit the report.

## Going on without waiting

Claude isn't always there. So after a report:

1. Look for `handoff/<task>-review.md` in your folder, for every task you handed in. A rejected one comes first: `git switch` to its branch, fix, report again, then merge that branch into the later ones.
2. No review yet: start the next task **on top of your last branch**: `git switch -c agy/T8 agy/T3`. Then `git merge main` and read the board again: tasks and their order can change. Check it with `npm run check T8 agy/T3`, so only the new task's files count.
3. **At most two reports may wait for review.** Then run `npm run wait <the oldest>` three times. Still nothing: stop, and tell the user in one sentence that Claude has to review.
4. A task marked **Taste** on the board: don't start a task that builds on it before it's accepted.
5. When a task was merged, merge `main` into your branch and use plain `npm run check <task>` again.

Ask the user only when a step needs their own hands or a choice is really theirs. They are an architect, not a programmer.
