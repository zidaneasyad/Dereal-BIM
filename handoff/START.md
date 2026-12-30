# Start here, Antigravity

You build BIM Studio. Claude Code reviews and merges. The user is an architect, not a programmer, and doesn't carry messages between you: everything goes through files.

## 1. Where you work
| | |
|---|---|
| Folder | only `scratch\bim-studio-antigravity`. Never `personal-bim-pitch`, `bim-studio-claude`, `bim-studio-fix`, `bim-studio-publish` |
| Branch | `agy/next`. Never `cloud` or `main`, never with force. Leave the old branch `agy/T2` alone: it comes back in T43 |
| App | `npm run dev:agy` in `app/`, port 5181. Never open 5180 (the user's own drawings), 5183 or 5173 |
| Test projects | new and empty ones only. Stop your server when you're finished |

**Before every part:** `git status` is clean, then `git fetch github` and `git merge github/cloud`.

## 2. What you read
1. `AGENTS.md`, once.
2. `handoff/CLOUD.md`, once: the part "The user pays for every step you take" and "The rhythm". They count for you too. For "branch `cloud`" read `agy/next`. When it says something else than `STANDARD.md` about testing or the report, `CLOUD.md` counts.
3. `design/drawing-quality.md`, once, for this package. The pictures in `handoff/refs/` are on this PC only: look, never commit or copy them.
4. Each task file when you begin that task, not earlier. Then only the code it names.

## 3. What you do now: package D, first half

| Order | Task | In one line |
|---|---|---|
| 1 | [T55.md](T55.md) | Pipette and syringe: take settings from one element, put them on others |
| 2 | [T50.md](T50.md), part 1 | Adding an element stays under 16 ms with 2000 elements |
| 3 | [T50.md](T50.md), part 2 | Choosing the surface of a material, seen in every drawing |
| 4 | [T50.md](T50.md), part 3 | Curves without lines in between |
| 5 | [T51.md](T51.md) | The look: distance, tone, shadow, colour, five ready-made looks |
| 6 | [T56.md](T56.md), part 1 | Planting: eight famous trees and plants, grown from rules |
| | **Stop** | Tell the user in one line that Claude can review |

T52, T53, T54 and the other parts of T56 come after that review. Don't begin them.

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
