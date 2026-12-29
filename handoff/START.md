# Start here, Antigravity

You build BIM Studio, Claude Code reviews and merges. Gemini in the cloud built from 29 December until its credit was used up; **you go on from there.** The user is an architect, not a programmer, and doesn't relay messages: everything goes through files.

## Where
- **Folder:** only `scratch\bim-studio-antigravity`. Never `personal-bim-pitch`, `bim-studio-claude`, `bim-studio-fix` or `bim-studio-publish`.
- **Branch:** `agy/next`. It is ready and starts from the newest `cloud`, with everything that is accepted. Your old branches `agy/T2` and `agy/T3` are finished and are in it.
- **Newest version, before every task:** `git fetch github`, then `git merge github/cloud`.
- **Push only your own branch:** `git push github agy/next`. Never `cloud` or `main`, never with force. Claude takes your work over into `cloud`.
- **App:** `npm run dev:agy` in `app/`, port 5181. Never open 5180 (the user's own drawings) or 5173. Test with new, empty projects only. Stop your server when you're finished.

## What to read, once
1. `AGENTS.md`.
2. `handoff/CLOUD.md`: the queue and the rules on working lightly. **They count for you too:** the user's limit is small. Where it says branch `cloud`, you use `agy/next`; what it says about the cloud container and AI Studio isn't for you.
3. The task file, its review if there is one, and only the code you need. From T4 on also `handoff/COMPLEX.md`.

## Now
**T35b, master layouts corrected** ([T35b.md](T35b.md)). Read [T35-review.md](T35-review.md) first: part A of T35 is accepted, B and C come back, with one cause behind most of it. Two parts, each its own commit ("T35b: part A, ...") and push:
- **A. One drawing, not two.** This one matters most. Write the test named there first and see it fail.
- **B. Usable without thinking.**

`npm run check` once at the end of each part, at most 5 lines for each in `handoff/T35b-report.md`. Look at the same master and its layout side by side, once in light and once in dark. After part B: stop, and tell the user in one line that Claude can review.

## Afterwards
Look for `handoff/<task>-review.md` after the merge. Something to repair comes first, then the next task of the queue in `CLOUD.md`. One task, push, stop. Ask the user only when a step needs their own hands or a choice is really theirs.
