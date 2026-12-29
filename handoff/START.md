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
**T35, master layouts** ([T35.md](T35.md)). T40 is accepted, see [T40-review.md](T40-review.md). It's big, so three parts, each its own commit ("T35: part A, ...") and push:
- **A. The built-in frame becomes data:** the record `master`, the drawing area, paper and margins, parts that hold to an edge. Old projects look and print exactly as before. Prove that first, everything else stands on it.
- **B. Make and edit masters:** the navigator, drawing on a master, logo, choosing another master on a layout.
- **C. Fields, numbering, and taking a master along** to another project.

`npm run check` once at the end of each part, at most 5 lines for each in `handoff/T35-report.md`. After part C: stop, and tell the user in one line that Claude can review.

## Afterwards
Look for `handoff/<task>-review.md` after the merge. Something to repair comes first, then the next task of the queue in `CLOUD.md`. One task, push, stop. Ask the user only when a step needs their own hands or a choice is really theirs.
