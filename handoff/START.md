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
**Package 1: T35b, then T37, then T9.** The packages and their rules are in `CLOUD.md` under "The queue". Three tasks in a row, each with its own commits, push and short report. No waiting in between, stop after the third.

1. **T35b, master layouts corrected** ([T35b.md](T35b.md)). Read [T35-review.md](T35-review.md) first. Part A, one drawing instead of two, matters most: write the test named there first and see it fail. Then part B. Look at the same master and its layout side by side, once in light and once in dark.
2. **T37, ready to go online** ([T37.md](T37.md)). Only points 1, 4, 5 and 6; the rest is done. You prepare, you never deploy.
3. **T9, measuring tape** ([T9.md](T9.md)).

After T35b the first download is at most 178 KB, after T9 at most 179. The limit in the check stays as it is; Claude raises it for package 2.

`npm run check` once at the end of each part or small task. After T9: stop, and tell the user in one line that Claude can review.

## Afterwards
Look for `handoff/<task>-review.md` after the merge. Something to repair comes first, then the next package in `CLOUD.md`. Ask the user only when a step needs their own hands or a choice is really theirs.
