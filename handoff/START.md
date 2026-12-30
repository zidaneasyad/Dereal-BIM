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
**Package 3: four small points, then T47, T46, T48, T7 and T10.** The rules for a package are in `CLOUD.md` under "The queue". Each task has its own commits, push and short report. No waiting in between, stop after T10.

1. **[P2-review.md](P2-review.md):** what Claude changed in your work and why, then the four small points at its end, one commit "P2: ...". No report.
2. **T47, icons instead of words** ([T47.md](T47.md)). Small.
3. **T46, the grid in every view** ([T46.md](T46.md)).
4. **T48, everything is an alignment** ([T48.md](T48.md)). Builds on T46.
5. **T7, schedules and the mezzanine cut-out** ([T7.md](T7.md)). The largest one.
6. **T10, properties you can see** ([T10.md](T10.md)). Taste: take time for the look.

At most 188 KB in the first download after T10; 185.3 are used. So nearly everything new loads later. No example names of people, titles or roles anywhere in the app.

`npm run check` once at the end of each part or small task. After T10: stop, and tell the user in one line that Claude can review.

## Afterwards
Look for `handoff/<task>-review.md` after the merge. Something to repair comes first, then the next package in `CLOUD.md`. Ask the user only when a step needs their own hands or a choice is really theirs.
