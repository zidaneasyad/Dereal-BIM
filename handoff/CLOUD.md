# Handoff for Gemini, working in the cloud

You continue BIM Studio, a private BIM drawing app for one architect. Antigravity built up to storeys (T3); you take over with **T8, the new screen**. Claude reviews afterwards.

**The budget is about 10 dollars. Every token counts.** Work in slices, commit and push after each, so nothing is lost when it runs out.

## Rules that are easy to break
- This is a finished codebase, not a starting point. **Don't scaffold, rewrite or convert it.** It's TypeScript, **Preact with signals (not React)**, Vite, our own CSS. No Tailwind, no component library, no new packages, no Gemini API or any other service in the app.
- Work on branch `cloud`. Never touch `main` or the `agy/` branches. Never force. Never commit an API key.
- Change only `app/src/ui/`, `app/src/settings/settings.ts`, `app/src/app.ts`, `app/src/app-types.ts`, `app/src/file/`, `app/src/session.ts`, `app/src/contracts.ts` (only add), `app/tests/`, `design/ui.md`.

## Read, in this order, and nothing else at the start
1. `AGENTS.md`, `handoff/T8.md`, `PLAN.md` section 3
2. `app/src/ui/screen.tsx`, `lists.tsx`, `stories.tsx`, `docks.tsx`, `state.tsx`, `app.css`
3. Search `contracts.ts` for the type you need. Don't read it whole; it has more than 1500 lines. Skip `design/architecture.md` and `design/tool-trees.md`.

`ui/stories.tsx` already holds the storey list and its settings, made to move into the navigator.

## The slices. One at a time, each works by itself
1. **Navigator on the right:** storeys, sections, elevations, saved views, layouts, publisher sets. One click opens, the current one is lit. The old View Map list in the bottom dock goes away.
2. **Properties on the left.** Each side folds separately and is remembered. The drawing never jumps.
3. **Settings of the chosen item** open below it in the navigator.
4. **Home page:** projects as cards with a small plan picture, New project, Open file. Appears at once, never waits for Drive.
5. 1280 x 720, dark theme, the rest of `T8.md`.

After each slice: `npm run check T8 cloud-start` in `app/`, look at the screen, commit with one plain sentence, push.

## Start
```
git clone https://github.com/zidaneasyad/Dereal-BIM && cd Dereal-BIM && git switch cloud
git fetch origin main:main --tags
cd app && npm ci && npm run dev
```
The app runs on port 5180. Without a terminal: change files only, and write in the report that the check hasn't run.

In the cloud there is no `G:` drive, no folder on the user's PC and no real project of the user. Test with a new empty project in the browser. Paths on `C:\` in other files mean the user's PC.

## Stop
When T8 is done, or the budget is nearly used: write `handoff/T8-report.md` as `handoff/STANDARD.md` asks: which slices are finished, what you saw working, what you didn't try, what is half done. Push. Don't start another task.
