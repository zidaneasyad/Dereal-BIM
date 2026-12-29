# T1 report: Saving into the Google Drive folder

## What changed
- `app/src/contracts.ts`: added optional `readonly needsPermission?: true` to the `'browser-only'` variant of `SaveState`. Nothing else changed in `contracts.ts`.
- `app/src/file/folder.ts` (new): `ProjectStore` over the File System Access API. Saves the remembered folder handle in a separate IndexedDB database (`bim-studio-folder` / `meta`) so `browserStore()` v1 stays intact. Ensures `BIM Studio/projects/` and `BIM Studio/backups/` exist inside the chosen folder. Checks date and size first and SHA-256 when they differ before writing, aborts interrupted writes, and reads back every written file to compare size and SHA-256. Ignores `.crswap` and non-`.denah` files in `list()`.
- `app/src/file/sync.ts`: independent queues for browser (300 ms) and Drive folder (4 s after the last edit, flushed on `visibilitychange` when hidden, `pagehide`, and `Ctrl+S`). No timer runs when nothing changed. Saves backup copies in `BIM Studio/backups/` on the first save of a session and at most once per hour afterwards, keeping the newest 20 plus 1 per calendar day for 30 days. Adds `resolveOnOpen`, `syncBrowserOnlyProjects`, `localBaseStore` (`bim-studio.synced`), and `onConnect()`. Never overwrites a changed file; saves mine beside it as `<name> (dua versi, <date>).denah` and opens the two-versions card.
- `app/src/file/settings-sync.ts` (new, loaded on demand via `import()` only when Drive is ready) and `app/src/settings/settings.ts`: syncs personal settings through `BIM Studio/settings.json` with newest timestamp winning per key and unknown keys preserved. Missing file is recreated from browser settings; damaged file is copied to `settings.damaged-<date>.json` and replaced cleanly without stopping the app.
- `app/src/app-types.ts` and `app/src/app.ts`: wires `folder.init()`, `resolveOnOpen`, `connectDrive()`, merged project list from browser and folder, safe `file.rename` across both stores (writing new files before dropping old ones), and `file.save` (`Ctrl+S` saves immediately without downloading; "Download copy" downloads `.denah`).
- `app/src/ui/docks.tsx` and `app/src/ui/app.css`: save state wording (`Saved in Drive`, `Saving`, `Saved here only` with reason on hover, `Reconnect Drive`, `Two versions`), auto-opens the two-versions card once per conflict, project menu controls (`Connect Google Drive folder`, `Reconnect Drive`, `Change Google Drive folder`, `Save now`, `Download copy`), and a dev-only `Test: 50 quick changes` menu item (removed from production builds). Widened `.q.st` min-width from `98px` to `112px`.
- `app/tests/folder.test.ts` (new): fake folder tests for all 9 required cases (normal save + 50-edit debounce + read-back + backup pruning; external change + mtime-only non-conflict; permission lost and regained; folder gone; disk full; mid-write throw and truncated write caught by read-back; `resolveOnOpen` + `choose('mine')`; first connection copying browser-only projects without deleting them; damaged and merged `settings.json`).

## Check result
`npm run check T1` passes on branch `agy/T1`:
- `Build and size`: `First download: 147.0 of 150 KB` (+3.9 KB over the 143.1 KB baseline, within the 4 KB limit). `settings-sync` is a lazy 0.8 KB chunk.
- `Types`: ok.
- `Tests`: ok.
- File boundaries and rules: all hold (no new packages, no `setInterval`, no changes outside allowed files).

## Checked in the real app (port 5181)
- Opened `http://localhost:5181/` at `1440x900` and `1280x720` in dark theme (zero console errors).
- Top-left corner showed `Untitled`, disabled Undo/Redo, and `Saved here only`. Hovering showed the tooltip `Connect a Google Drive folder in the project menu.`.
- Project menu showed `Connect Google Drive folder`, `New project`, `Open file`, `Save now`, `Download copy`, `Composites and materials`, and `Test: 50 quick changes`.
- Clicked `Test: 50 quick changes`: wall appeared, Undo enabled, docks did not jump at `1440x900` or `1280x720`, and `Saved here only` stayed on one line with clear spacing from the top dock.
- Follow-up fix after that check: updated `Test: 50 quick changes` (dev-only) to spawn the wall at the current view centre and report `Saved here only: ...` when no Drive folder is connected.
- Dev server on port 5181 was stopped after checking.

## Not tested yet
- Real Google Drive for desktop (`G:`) folder picker, persistent permission after browser restart, real external file edit, real Drive pause, and leftover `.crswap` files on `G:`. Only the user can run these steps.
- Light theme screenshot was not re-captured separately (no colours, shadows, radii, or fonts were added).
- Opening a second browser tab with the same project simultaneously in Chrome/Edge.
- Re-running the browser check after the tiny dev-only `test50Changes` toast/position edit.

## 5-minute test for the user
Use a new empty folder `BIM Studio test` on your Google Drive (`G:`). Do not pick a folder with real projects.

1. **Connect (1 min):** Start BIM Studio (`npm run dev:agy` -> `http://localhost:5181`). Open the project menu (`Untitled`), click **Connect Google Drive folder**, pick `BIM Studio test`, and allow editing. Check that the folder now contains `BIM Studio/projects/` and `BIM Studio/backups/`, and the top-left status changes to **Saved in Drive**.
2. **50 quick changes (1 min):** Open the project menu and click **Test: 50 quick changes**. Wait 5 seconds. Check that the status goes from **Saving** back to **Saved in Drive**, and that `BIM Studio/projects/Untitled.denah` and one file inside `BIM Studio/backups/` exist with no leftover `.crswap` files.
3. **Restart (1 min):** Close the window/tab and open `http://localhost:5181` again. If it reconnects automatically, check that the wall is still there and status says **Saved in Drive**. If the browser asks again, status will say **Reconnect Drive**: click it once to allow.
4. **Outside change (1 min):** In Windows Explorer, copy a second `.denah` file (or rename a backup copy) over `BIM Studio/projects/Untitled.denah` (or edit a byte). Back in the app, move the wall once and wait 5 seconds. Check that the **Two versions** card appears, the outside file is not overwritten, and a `(dua versi, ...)` copy sits beside it. Pick one version to keep.
5. **Drive paused (1 min):** Pause Google Drive for desktop (or disconnect the folder temporarily), move the wall once, and press `Ctrl+S`. Confirm the app stays smooth, work stays in the browser, and if the folder disappears the status says **Saved here only** (hover for the reason). Resume Drive, click **Saved here only** (or wait and press `Ctrl+S`), and confirm it returns to **Saved in Drive**.
