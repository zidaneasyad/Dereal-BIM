# Start here, Antigravity

You build BIM Studio, Claude Code reviews and merges. Gemini in the cloud built from 29 December until its credit was used up; **you go on from there.** The user is an architect, not a programmer, and doesn't relay messages: everything goes through files.

## Where
- **Folder:** only `scratch\bim-studio-antigravity`. Never `personal-bim-pitch`, `bim-studio-claude`, `bim-studio-fix` or `bim-studio-publish`.
- **Branch:** `agy/next`. It is ready and starts from the newest `cloud`, with everything that is accepted. Your old branch `agy/T2` (the AI connection) isn't in it yet: it comes back in T43. Leave it as it is, never delete it.
- **Newest version, before every task:** `git fetch github`, then `git merge github/cloud`.
- **Push only your own branch:** `git push github agy/next`. Never `cloud` or `main`, never with force. Claude takes your work over into `cloud`.
- **App:** `npm run dev:agy` in `app/`, port 5181. Never open 5180 (the user's own drawings) or 5173. Test with new, empty projects only. Stop your server when you're finished.

## What to read, once
1. `AGENTS.md`.
2. `handoff/CLOUD.md`: the queue and the rules on working lightly. **They count for you too:** the user's limit is small. Where it says branch `cloud`, you use `agy/next`; what it says about the cloud container and AI Studio isn't for you.
3. The task file, its review if there is one, and only the code you need. From T4 on also `handoff/COMPLEX.md`.

## Now
**Package 2: four small points, then T4, T42 and T38.** The rules for a package are in `CLOUD.md` under "The queue". Each task has its own commits, push and short report. No waiting in between, stop after T38.

1. **[P1-review.md](P1-review.md):** the four small points at its end, one commit "P1: ...". No report.
2. **T4, sections** ([T4.md](T4.md)): dimensions that follow, four elevations at once. The largest of the three; T42 stands on it.
3. **T42, rooms label themselves** ([T42.md](T42.md)), in plan and section.
4. **T38, 3D on a layout as lines and fills** ([T38.md](T38.md)). No image at all.

At most 182 KB in the first download after T38. New since you started: "What a hand can do, an AI can do" in `AGENTS.md`. It counts for every new button and setting.

`npm run check` once at the end of each part or small task. After T38: stop, and tell the user in one line that Claude can review.

## Afterwards
Look for `handoff/<task>-review.md` after the merge. Something to repair comes first, then the next package in `CLOUD.md`. Ask the user only when a step needs their own hands or a choice is really theirs.
