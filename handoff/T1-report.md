# T1 report, round 2: Saving into the Google Drive folder

All 9 points from `handoff/T1-review.md` are fixed on branch `agy/T1`:

1. **Failed browser save shown clearly:** `saveBrowser` records `why: 'failed'` and thrown errors in `bErr`, which takes highest priority in `setState()`, shows `Not saved` with `.warn` styling and tooltip, and surfaces the reason in the status bar (`app/src/file/sync.ts`, `app/src/ui/docks.tsx`, `app/src/ui/app.css`).
2. **Verified backups before overwrite or drop:** `keepFolder` and `keepBrowser` read back every backup and verify length and SHA-256; `choose('mine')` and `choose('theirs')` stop with `conflict.error` shown in the card and keep every file untouched if the backup or write fails (`app/src/file/sync.ts`, `app/src/ui/docks.tsx`).
3. **Slow Drive never silently overwrites:** removed the blind `fKnown ??= folder.read(path)` initializer; `saveFolder` compares against `base` whenever `!fVerified`, so a newer or divergent Drive file enters `two-versions` instead of being overwritten (`app/src/file/sync.ts`).
4. **Exact backup name matching:** `isBackupOf(path, base)` matches only `<base> <timestamp>.denah` or `<base> <1..10>.denah`, used across pruning, earlier-versions listing, browser 10-slot rotation, and renaming (`app/src/file/sync.ts`).
5. **Per-folder last-synced memory:** `FolderStore` persists a folder `id` (`drive-id` in `bim-studio-folder`/`meta`, regenerated when `pick()` chooses a different directory via `isSameEntry`); `baseKey(folder, path)` scopes hashes by folder ID so another folder never replaces mine (`app/src/file/folder.ts`, `app/src/file/sync.ts`).
6. **Safe rename:** `renameProject` refuses while in `two-versions` or when saving failed, verifies the old Drive file still equals the last-synced SHA-256 both before and after writing the new name, rolls back on mismatch, and moves only exact matching backups (`app/src/file/sync.ts`, `app/src/app.ts`).
7. **Instant open from browser, lazy-loaded Drive:** `createApp` opens immediately from `browserStore()` with no static import of `folder.ts`, then loads `folder.ts` with `import()` after the first paint and runs `reconcile()` in the background (reloading if Drive is newer and `store.rev === 0`, or flagging `two-versions` if local edits already exist) (`app/src/app.ts`, `app/src/file/sync.ts`).
8. **No false "Saved in Drive":** `activate()` returns `false` and records `folder.error` when `BIM Studio/projects` or `backups` cannot be reached; `setState()` reports `saved` only when `folder.state === 'ready'`, `fVerified` is true, and there are no errors or pending edits (`app/src/file/folder.ts`, `app/src/file/sync.ts`).
9. **Retry once on focus and online:** registers `focus` and `online` listeners to retry failed/dirty/unverified saves once, with no repeating timer (`app/src/file/sync.ts`).

## `contracts.ts` additions
- `SaveState`: added optional `readonly needsPermission?: true` and `readonly failed?: true` on `'browser-only'`, and optional `readonly error?: string` on `'two-versions'`. Nothing else changed.

## Check and size
`npm run check T1` passes on branch `agy/T1`:
- `Build and size`: `First download: 147.0 of 150 KB` (+3.9 KB over the 143.1 KB baseline).
  - First: `index-*.js` 131.9 KB, `view-*.js` 9.0 KB, `index-*.css` 5.2 KB, `browser-*.js` 0.9 KB.
  - Later (lazy): `view3d-*.js` 138.1 KB, `publish-*.js` 2.8 KB, `folder-*.js` 1.8 KB, `settings-sync-*.js` 0.8 KB.
- `Types`: ok.
- `Tests`: ok. All 5 review tests verbatim plus tests for points 6, 7, 8, and 9 pass in `app/tests/folder.test.ts` (17 tests total).
- Rules and allowed files: all hold.

## Live check (port 5181)
- Opened `http://localhost:5181/` at `1440x900`: rendered immediately with zero console errors.
- Top-left corner showed `Saved here only`; hovering showed `Connect a Google Drive folder in the project menu.`.
- `Test: 50 quick changes` showed the toast `50 quick changes done. Saved here only: Connect a Google Drive folder in the project menu.` with zero console errors. Wall was vertically centred (left end past the viewport edge because `session.view.centre` is `[0, 0]` on the default canvas zoom/offset).
- Dev server on port 5181 was stopped after checking.
