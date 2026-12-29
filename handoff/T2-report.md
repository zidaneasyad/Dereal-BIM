# T2 Report — My own AI draws in the open app

Branch: `agy/T2` (merged latest `main` at `61a2f51`, including `.dbim` file ending rename from `d6185f7`).

## What changed

- **Six AI tools (`app/src/ai/tools.ts`):** Implemented `find`, `describe`, `run`, `look`, `check`, and `undo` matching `AiTools` in `app/src/contracts.ts`. Core helpers (`createLook`, `modelBox`, `band`, `region`, `centroid`, `inGroups`, `resolve`, `setWhere`, `where`, `defaultStyle`) are passed in via `AiCore` dependency injection so Rolldown keeps the AI modules out of the first download.
- **Safety rules:** `run` refuses `ai: 'no'` commands with `only-by-user`, passes `basedOn` to reject stale edits (`changed-meanwhile`), refuses elements the user is actively editing (`user-is-editing`, only while a tool has `step > 0 || preview`), and groups all calls in one request as a single undo step. `undo` only reverts when `rev` matches and the last commit was made by AI.
- **Pointing by meaning (`app/src/core/where.ts` delegate + lazy `app/src/ai/where.ts`):** Kept `app/src/core/where.ts` small with a mutable `setWhere` delegate supporting ids, `id:part`, groups, `[x, y]`, `left`/`right`/`outside`/`inside`, `{toward}`/`{away}`, `start`/`end`, and `{near}`/`{far}`. Full semantic matching (case-insensitive labels, module `words` such as grid axes and room names, `{on, from, dist}`, `{between: [a, b]}`, `{near, kind, within}`, `{cross: [a, b]}`, `{at, plus}`, `{find: {...}}`, and ambiguity refusal returning `candidates`) lives in lazy `app/src/ai/where.ts` and loads when AI connects or in headless mode.
- **Side/end resolution in commands (`app/src/core/command/run.ts`):** Resolves `side` and `end` settings in `args.set` and `outside`/`inside` words via `where`.
- **Self-describing guide (`app/src/modules/*/about.ts` + `app/src/ai/guide.ts`):** Added `about.ts` for all 13 modules (`wall`, `door`, `window`, `opening`, `column`, `slab`, `zone`, `grid`, `dimension`, `text`, `line`, `fill`, `object`). Added a missing `about.ts` check in `app/scripts/check.mjs`. `describe` without a topic returns a compact index under 60 lines. `look` with `as: 'text'` prints one line per element; `as: 'picture'` returns SVG with `data-id` attributes.
- **Missing module words (`app/src/modules/grid/index.ts`):** Added `words` matching for grid axes (e.g. `"axis 3"`).
- **Local MCP helper (`helper/bim-helper.mjs`):** Zero-dependency Node script speaking MCP over stdio to the AI client and HTTP/SSE strictly on `127.0.0.1:47811` to the browser app. Enforces Host and Origin allowlists (`localhost:5180/5181`, `127.0.0.1:5180/5181`, or `BIM_APP_ORIGIN`), uses HMAC-SHA-256 pairing with a 12-character code stored in `~/.bim-studio/helper-pair.json` (using atomic `wx` creation to avoid concurrent startup races), and proxies a second AI client over HMAC-authenticated `/mcp-proxy` on `EADDRINUSE`.
- **Browser link and UI (`app/src/ai/link.ts`, `app/src/app.ts`, `app/src/app-types.ts`, `app/src/ui/docks.tsx`, `app/src/ui/app.css`, `app/src/draw/canvas.ts`):** Lazy-loads `ai/link.ts` on demand. Added `"Connect AI"` / `"Disconnect AI"` in the project menu, a quiet `AI` pill with accent dot while connected, an inline `#aipair` pairing dialog, `<path>.open` lock file management (`.dbim.open` after merging `main`), and a 900 ms blue flash for `c.by === 'ai'` commits on canvas.
- **Headless CLI (`app/src/headless.ts`, `app/scripts/denah.mjs`, `app/package.json`):** Added `openHeadless` / `allModules` and `"denah": "node scripts/denah.mjs"`. Refuses to mutate when `<file>.open` exists or when the file hash changes on disk, and writes atomically. Updated usage text to `<project.dbim>`.
- **Check script note (`app/scripts/check.mjs`):** Allowed untracked `handoff/T<n>-review.md` files written by Claude for earlier tasks so they do not trip the changed-files check.

## Bundle size (`node scripts/size.mjs`)

- Baseline at `e0e36a6` (before `.dbim` merge on `main`): `147.0 KB`.
- `agy/T2` after moving semantic `Where` to `app/src/ai/where.ts` (before merging `d6185f7`): `149.1 KB` (`+2.1 KB` vs `e0e36a6`).
- `agy/T2` after merging `main` (`61a2f51`, which added `.dbim` migration in `format.ts`/`sync.ts`/`app.ts`): **`149.5 of 150 KB`** (`+2.5 KB` vs pre-`.dbim` `e0e36a6`; exact delta vs `61a2f51` not rebuilt separately on `main`).
- Confirmed lazy (`later`) chunks, excluded from first download:
  - `guide-BOQCxnQ2.js` — `11.8 KB` (contains `ai/guide.ts` and all 13 `about.ts` files)
  - `link-CVpkedlK.js` — `8.2 KB` (contains `ai/link.ts`, `ai/tools.ts`, and `ai/where.ts`)
  - `folder-BCt8Q4Uc.js` — `1.9 KB`
  - `publish-ClUeQ9Ok.js` — `2.8 KB`
  - `settings-sync-MWe-d2G-.js` — `0.8 KB`
  - `view3d-CNFl4SMy.js` — `138.1 KB`
- First download chunks:
  - `index-CDafOjR_.js` — `131.9 KB`
  - `view-JHGATPI3.js` — `5.7 KB`
  - `index-5BVLUd4B.css` — `5.2 KB`
  - `preload-helper-DZVajFyO.js` — `3.7 KB`
  - `format-Tr3IM9s9.js` — `2.9 KB`
  - `rolldown-runtime-P3Pd_6ND.js` — `0.2 KB`

## Verification

- `npm run check T2` (in `app/`): passed (`Types`, `Tests`, `Build and size: First download: 149.5 of 150 KB`, `All rules hold.`).
- `node helper/test.mjs` (repo root): passed (`ok helper + denah CLI tests passed`, covering HMAC pairing, Origin/Host checks, SSE/MCP tool calls, concurrent startup / second-client proxy, and `denah.mjs` CLI).
- `app/tests/ai.test.ts`: covers `about.ts` completeness, `<60`-line guide index, section 14 tasks 1–10, `only-by-user` (real `file.restore`), `changed-meanwhile`, `user-is-editing`, `look` text and SVG, and empty `find` note.
- Live browser check on `http://localhost:5181/` (single tab, `dev:agy` stopped after check):
  - Zero console or page errors on load, menu open, `"Connect AI"` click, and resize (expected refused fetch to `http://127.0.0.1:47811/hello` when helper is stopped).
  - `"Connect AI"` appears in the project menu and shows: `AI helper is not running on this computer (port 47811). Start it from your AI client first.`
  - Layout clean with zero horizontal overflow or overlaps at both `1440×900` and `1280×720`.

## MCP config text (not edited directly)

No Claude Code or Antigravity settings files were modified. Add this entry manually to connect either client:

### Claude Code (`~/.claude.json` or `.mcp.json`)

```json
{
  "mcpServers": {
    "bim-studio": {
      "command": "node",
      "args": [
        "C:\\Users\\Zidane Asyad\\.gemini\\antigravity\\scratch\\bim-studio-antigravity\\helper\\bim-helper.mjs"
      ]
    }
  }
}
```

### Antigravity (`mcp_config.json`)

```json
{
  "mcpServers": {
    "bim-studio": {
      "command": "node",
      "args": [
        "C:/Users/Zidane Asyad/.gemini/antigravity/scratch/bim-studio-antigravity/helper/bim-helper.mjs"
      ]
    }
  }
}
```
