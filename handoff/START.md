# Start here, Antigravity

**First of all, asked for by the user on 31 December: [T60](T60.md), how every element is held and moved. Before T58, T52 and new plants. What follows it: [T61-elements](T61-elements.md), a list to cut tasks from. Start from branch `review/d1`: it has the newest plants and handles.**

You build Dereal BIM. Claude Code reviews and merges. The user is an architect, not a programmer, and doesn't carry messages between you: everything goes through files.

## 1. Where you work
| | |
|---|---|
| Folder | only `scratch\bim-studio-antigravity`. Never `personal-bim-pitch`, `bim-studio-claude`, `bim-studio-fix`, `bim-studio-publish` |
| Branch | `agy/next`. Never `cloud` or `main`, never with force. Leave the old branch `agy/T2` alone: it comes back in T43 |
| App | `npm run dev:agy` in `app/`, port 5181. Never open 5180 (the user's own drawings), 5183 or 5173 |
| Test projects | new and empty ones only. Stop your server when you're finished |

**Before every part:** `git status` is clean.

## 2. What you read
1. `AGENTS.md`, once.
2. `handoff/CLOUD.md`, not needed this time: the part "The user pays for every step you take" and "The rhythm". They count for you too. For "branch `cloud`" read `agy/next`. When it says something else than `STANDARD.md` about testing or the report, `CLOUD.md` counts.
3. `design/drawing-quality.md`, only for T52 to T54. The pictures in `handoff/refs/` are on this PC only: look, never commit or copy them.
4. Each task file when you begin that task, not earlier. Then only the code it names.

## 3. What you do now

**Finished and pushed counts, begun doesn't.** Your limit is small: work as in the last six tasks.

First, once: `git fetch github`, `git merge github/review/d1`. From now on merge `github/review/d1`, not `cloud`, until Claude writes otherwise.

| Order | Task | In one line |
|---|---|---|
| 1 | [D4-review.md](D4-review.md), [D5-review.md](D5-review.md) | Snapping in every edit, under "Do now", 3D included |
| 2 | [T11.md](T11.md) | Only part 3: railing on stairs |
| 3 | [T58.md](T58.md) | Priority where elements overlap. **Built on 2 January**, [report](T58-report.md) |
| 4 | [T52.md](T52.md) | Section perspective, cut open, lifted apart. Only with a fresh limit |
| | **Stop** | Tell the user in one line that Claude can review |

**To save your limit:**
- Read this file, `AGENTS.md` and the one task file. Skip `CLOUD.md` and `drawing-quality.md` this time.
- Search for the name you need, then read only that part of the file. No tour through the code.
- No subagents, no browser recordings. One screenshot per task, taken halfway through an edit, not after it.
- One full check per task, just before the commit. Push after every task.
- Don't begin a task you can't finish: stop there and push.

T53 and T54 come after that. Don't begin them.

**New rule: every built-in name is English** (storeys, layers, materials, looks). Indonesian only for what exists only in Indonesia. Names in old projects stay as they are.

Planting (T56), gutter (T25) and foundation (T17) come after the essentials. Don't begin them.

New since your last work, all by Claude: the Plant tool with its first tree (how to merge it with your T50 is in [T56.md](T56.md), under "Now"), hatches, roofs with nodes, cut faces and several cut planes in 3D, fading with distance. What changed in your own work is in [P2-review.md](P2-review.md). The cut planes are described under "Cut planes" in `design/ui.md`. Use these, don't build them again.

## 4. How each part goes
1. A plan of at most ten lines. Then build it whole.
2. While building, only the test file of what you change.
3. Try "Must hold" at its two or three most important points in the running app, once.
4. `npm run check` once. If "Tests again, alone" passes, all is well.
5. Add to `handoff/<task>-report.md`, at most 15 lines for the task: what works and you saw, what you didn't try, what is half done.
6. Commit with the task's name first, such as `T55: ...`, and `git push github agy/next`.
7. Go on with the next one, without waiting.

## 5. When something is in the way
- The same thing fails twice: undo that piece, write one line in the report, go on. When the next part needs it, stop there.
- You need a file the task doesn't allow: leave it, write why in the report.
- Limit nearly used up: finish or undo what is open, push, stop. In the next session `git log` and the reports say where to go on.
- `handoff/<task>-review.md` has something to repair: that comes first.
- Ask the user only when their own hands are needed or the choice is really theirs.

## 6. What this user always wants
- Icons instead of words. The name shows on hover.
- First click selects, second acts. No hold and drag.
- The next step is one click away, and nothing is hidden.
- What is drawn can be changed afterwards, alone and with others.
- No sample drawings, and no example names of people, titles or roles anywhere in the app.
- "Not tried" is a good answer. "Works" for something you haven't seen isn't.
