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
**Package D: drawings of the best quality.** The user wants it before package 3. Read `design/drawing-quality.md` first, once, and look at the pictures in `handoff/refs/` (only on this PC, never commit them).

1. **[P2-review.md](P2-review.md):** read what Claude changed and added since. Nothing left to build in it.
2. **T50, parts B, D and E** ([T50.md](T50.md)). A and C are done. Begin with E.
3. **T51, the look: distance, tone, shadow, colour** ([T51.md](T51.md)). Distance is half done, the file says what is left. **Then stop,** and tell the user in one line that Claude can review.

**Claude works at the same time on the cut plane in 3D.** Until a commit "Cut planes" is in `cloud`, leave these alone: `ui/space.ts`, `ui/stage.tsx`, `ui/nav-settings.tsx`, `ui/docks.tsx`, `ui/context.tsx`, `view3d/`, `core/slice.ts`, `core/command/list.ts`. In `core/hidden.ts` and `sheet/hidden-doc.ts` Claude changes only how the cut is handed over. Merge `github/cloud` after every part, not only before a task.
4. After that review: **T52** ([T52.md](T52.md)), **T53** ([T53.md](T53.md)), **T54** ([T54.md](T54.md)). In T54 the first people and trees go to Claude before you draw more.

Then package 3: T47, T46, T48, T7, T10.

The rules for a package are in `CLOUD.md` under "The queue". There is no fixed size limit any more, see "Light" in `AGENTS.md`. No example names of people, titles or roles anywhere in the app. `npm run check` once at the end of each part.

## Afterwards
Look for `handoff/<task>-review.md` after the merge. Something to repair comes first, then the next package in `CLOUD.md`. Ask the user only when a step needs their own hands or a choice is really theirs.
