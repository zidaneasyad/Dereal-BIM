# T37 report

- **Scope:** Points 1, 4, 5, and 6 only (points 2 and 3 left untouched: `app/wrangler.jsonc` and `app/public/_headers`). Nothing deployed.
- **Point 1 (any address):** Searched `app/src/` — zero `localhost`, port, or `http(s)://` dependencies (only the SVG XML namespace in `draw/svg.ts`).
- **Point 4 (new version / expired login while open):** Added `isVersionError()` (`file/sync.ts`) and `reportNewVersion()` (`ui/later.ts`), wired into `later()`, `stage.tsx` (`load3d`), and `vite:preloadError` (`screen.tsx`). On missing hashed chunks or HTML login responses, it saves current work via `app.files.saveNow()` first, then shows a sticky `"A new version is ready."` notice with a `"Reload"` button. Never reloads automatically.
- **Point 5 (Drive hint):** `ui/home.tsx` shows one quiet line when there are no projects and Drive is not yet connected at the current address.
- **Point 6 (two-address conflict):** Added `tests/t37.test.ts` verifying two browser stores sharing one Drive folder enter `two-versions` instead of overwriting the newer file, plus tests for `isVersionError()`.
- **Not tried:** Live Cloudflare deployment or replacing a served `dist/` folder while a real browser tab is open (only unit-tested the matcher and conflict sync).
- **First download:** `177.9 KB` → `178.0 KB` of `180 KB` (`public/_headers` inline-script SHA-256 hash check passes).
- **`contracts.ts`:** unchanged.
- **If I were Claude, I would check:** replacing `dist/` under a live served tab to confirm the `"Reload"` bar appears after `saveNow()`, and verifying the `sections.ts` dynamic import failure path (currently logs and returns `false`).
