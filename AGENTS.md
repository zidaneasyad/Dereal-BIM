# Dereal BIM: rules for every agent

A BIM drawing app made for one architect, open to everyone who wants to use it. Claude Code and Antigravity both build it. **Claude reviews and merges. Nothing reaches `main` without that review.**

The user isn't a programmer. Talk to them in architect terms, short and plain. Their own words about this app: "super light but beautiful", "very snappy and intuitive", "clean like Apple, G2 curves", "not like a cockpit", "the point is the tools, not the test object", "it fell short when I asked to modify or improve something".

## Where things are

| What | Where |
|---|---|
| The whole plan: done, connected, next | `PLAN.md` |
| Older milestones | `milestones.md` |
| Tasks, reports and reviews | `handoff/`, starting with `handoff/START.md` and `BOARD.md` |
| What Claude expects and compares with | `handoff/STANDARD.md` |
| Types shared by all parts. This is the law | `app/src/contracts.ts` |
| How it's built and why | `design/architecture.md` |
| Every tool, setting and command name | `design/tool-trees.md` |
| The look, shortcuts, icon rules | `design/ui.md`, `app/src/ui/tokens.css` |
| Later tools. Keep their doors open | `design/future-tools.md` |

## Working together

- **Antigravity works in its own copy** of the project, on its own branch, and runs the app on port **5181**: `npm run dev:agy` in `app/`. Claude uses the main folder and port 5180. Port 5173 belongs to another app: never open it.
- Claude's time is scarce: hand in work that needs one review. Try every point of the task yourself in the real app first, and look for what could break it.
- One task at a time, several in a row as a package (`handoff/CLOUD.md`). Read the task file, then only the code you need.
- Change only the files the task allows. If you need another file, stop and write why in your report.
- Commit small steps on your branch with one plain sentence each. Never commit to `main` or merge into it. Merging `main` into your own branch is right. The online copy is `github.com/zidaneasyad/Dereal-BIM`. **Everyone can read it,** old versions too: nothing personal in code, tasks, reports or commit messages (names, clients, employer, addresses, folders of a PC). Push your own branch there, never `main`, never with force.
- When you're done: `npm run check <task>` in `app/` passes, then write `handoff/<task>-report.md` and commit it. That file is the signal that you're finished.
- Don't stand still while a review is missing: `handoff/START.md` says how to go on with the next task, with at most one package waiting.

## Light

- No new packages. No new config files. No code for later features.
- Shortest clear code. No wrapper classes, unused options, commented-out code or second way to do the same thing. A comment only where a rule isn't obvious.
- No fixed limit for the size (user, 30 December 2026): a useful feature that is light may come in. What counts is that the app opens at once and editing stays under 16 ms. What isn't needed for the first plan on screen loads later. A task that adds more than 10 KB to the first download says why in its report. "At most ... KB" in older task files is a guide, not a limit.
- `three` only in `src/view3d/`, loaded with `import()`. Big or rare parts load when they're used.
- No timers or loops that keep running. Paint and calculate only when something changed.

## Snappy

- Every click, key and view change answers in the same frame. Motion 120 ms at most, and it never delays input.
- One edit, and one step of a live preview, under 16 ms with 300 walls. Pan and zoom too.
- The drawing never jumps when a panel, dock or selection changes.

## Behaviour

- First click selects, second click acts. **No hold and drag** (panning with the middle button is the one exception).
- Every element can be drawn, moved, copied, rotated, mirrored, stretched and changed in every setting, alone and together with others. An element that can't be modified isn't finished.
- The preview is the real command on a draft, so what I see is what I get. One action is one undo step. `Esc` goes back exactly one step.
- Everything follows: when a wall moves, what belongs to it moves too. Nothing silently disappears. What can't work is shown with one plain sentence that says what is wrong and what would work.
- Everything is English with Archicad terms, also names of storeys, layers and materials (Floor 1, Light block 100). Indonesian only for what exists only in Indonesia, such as a local plant.
- The app starts empty. No sample project, tips, welcome screen or help.

## Structure

- An element is one folder in `src/modules/`. It never imports another module. It asks for abilities (`Ask`), never for an element by name.
- `src/core/`, `src/draw/` and `src/view3d/` never name an element.
- **What a hand can do, an AI can do.** Every new button, setting or record gets a command, and can be read back. Working something out in `ui/` that changes a drawing isn't allowed.
- The screen changes the model only through commands. A command never depends on selection, view or open panels, never waits for the user, and says exactly what it changed.
- If `contracts.ts` has to change: only add, never change the meaning of what's there, and list every addition in your report.
- Files made with an older version must still open.

## Look

- Use what is in `src/ui/` and `tokens.css`. No new colours, shadows, radii or fonts.
- A drawing is lines, fills and text, never a picture of the model. Also 3D on a layout (T38).
- Quiet by default: one accent colour, thin lines, no boxes inside boxes, no bold where size is enough. A panel appears only when it's needed.
- Icons: hand-drawn in plan language, following `design/ui.md` section 8. Every tool with more than one way must have an icon in `ui/icons.tsx` and `panel.tsx` (enforced by tests).
- A drawing has a clear line hierarchy: heavy for cut, thin for edges, finest for surfaces. Solid at 1:100, layers at 1:50.
- Light and dark, 1440 x 900 and 1280 x 720.

## Testing

- A few short tests for what would be expensive to get wrong. Tests use throwaway shapes, not a building.
- Then try it in the real app like an architect would, once, and look at it. Report honestly what you saw and what you didn't try.
- This PC is short on memory: one test command at a time, one browser tab, stop your server when you're finished.

## Never

- Save anything of this project in storage or an account of an employer, or anywhere online except the repository above. The built app, without any project in it, may stand on the user's own Cloudflare, behind a login for the user alone. Only when the user asks for it, and only as `handoff/PUBLISH.md` says. Never commit a key, a password or a project file of the user.
- Copy or rewrite code under GPL, AGPL or without a licence. Read the licence in the folder itself; see "Parts from others" in `design/future-tools.md`.
- Delete or overwrite a user's project file. Test with new files and folders only.
- Edit settings of Claude, Antigravity or the browser. Write down what the user has to do instead.
- Say something works when you haven't seen it work.

## What gets sent back

A review rejects a task when: the check fails; a preview differs from the result; an edit is missing or needs too many clicks; something feels slow; it looks like a different app; it added weight without use; a neighbour doesn't follow; an error is swallowed; or the report claims more than was tested.
