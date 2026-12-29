# T2 Report (Round 2) — My own AI draws in the open app

Branch: `agy/T2` (merged latest `main` at `5e31a5d`, including sections, stairs, roofs, beam, railing, gate, direct editing, 3D editing, and the 180 KB size limit).

## Round 2 fixes (`handoff/T2-review-2.md`)

1. **Numeric filters and unknown-filter refusal (`app/src/ai/where.ts`, `app/src/ai/tools.ts`):** `find` supports `{ lt, gt, min, max }` numeric comparison objects on `thickness` and `set` values. Any unknown filter key or unknown operator returns `ok: false, refused: 'bad-argument'` naming the valid keys/operators instead of returning an empty list.
2. **Composite skins guide (`app/src/ai/guide.ts`):** Added a clear rule in the `<60`-line index pointing to `library.composite` with `do: "edit"` for changing plaster, layers, or thickness everywhere. `describe` also matches `plaster`, `layers`, `skins`, `thickness`, `thickness everywhere`, and `composite` with a concrete `c-ringan-100` 20 mm plaster example.
3. **Direct `find` filters and no `"undefined"` (`app/src/ai/tools.ts`, `app/src/ai/where.ts`, `helper/bim-helper.mjs`):** `find` accepts direct filter keys (e.g. `{ kind: 'wall' }`) alongside `{ where: ... }`. Updated the helper MCP `inputSchema` so `where` is optional and direct filter keys are listed. Replaced raw `JSON.stringify(undefined)` interpolation with `fmtW` so refusal messages never contain `"undefined"`.
4. **`describe` lookup (`app/src/ai/guide.ts`):** Finds commands by short suffix (`curveEdge` → `edit.curveEdge`; ambiguous suffixes list all full matches). Finds elements by id or label with full computed metrics (`length`, `height`, `thickness`, `turn`, `radius`, `rise`), `shape`, resolved `settings`, `parts` (with `label:part` example), `quantities`, and `issues`. Reports ambiguous labels clearly instead of saying `"Unknown topic"`.
5. **Argument-name refusal hints (`app/src/core/command/run.ts`):** Unknown or missing arguments name the required argument and include a concrete example hint (for example, `edit.curveEdge` takes `"part", such as "W-002:middle"`).
6. **Headless CLI `undo` refusal (`app/src/ai/tools.ts`, `app/src/headless.ts`, `app/scripts/denah.mjs`):** Added `{ singleShot: true }` for `denah.mjs` so `undo` returns a clear refusal explaining that each CLI run starts fresh from the saved file and pointing to `dry: true` on `run()`.
7. **Direct answers after edits and finds (`app/src/ai/tools.ts`, `app/src/ai/guide.ts`):** `find` includes `length`, `height`, and `thickness` in `short` for path elements. `run()` appends exact `radius`, signed `rise` (matching `turnOf` in `core/command/list.ts`: `-(chord / 2) * tan(turn / 4)`), and `turn` in `note` after `edit.curveEdge` (both real and `dry: true` runs).
8. **`look` picture size note (`app/src/ai/guide.ts`):** Documented in both the index and `describe({ topic: 'look' })` that `look({ as: 'picture' })` returns about 20 KB of SVG text and to call `look({ as: 'text' })` first.

## New `about.ts` files for merged `main` modules

- Added `about.ts` for all 6 new modules: `beam`, `stair`, `roof`, `section`, `railing`, and `gate`.
- Added missing `underRoof` setting doc to `app/src/modules/wall/about.ts`.
- All 19 modules now pass the completeness check in `app/tests/ai.test.ts` with the no-topic index strictly under 60 lines.

## Other updates

- `app/scripts/check.mjs`: allowed untracked `handoff/T\d+-review.*\.md` files left by Claude so prior reviews (`T1-review.md`, `T2-review.md`, `T2-review-2.md`) do not trip the changed-files check.

## Bundle size (`node scripts/size.mjs`)

- `First download: 165.1 of 180 KB` (`first-HhIN4HtC.js` 160.2 KB, `first-B5Sy19Cf.css` 4.7 KB, `rolldown-runtime` 0.2 KB).
- Lazy (`later`) chunks confirmed outside first download:
  - `guide-BV4x94R2.js` — `15.1 KB` (includes `ai/guide.ts` and all 19 `about.ts` files)
  - `link-VOQQ3nDn.js` — `9.2 KB` (includes `ai/link.ts`, `ai/tools.ts`, and `ai/where.ts`)
  - `folder`, `library`, `publish`, `section`, `settings`, `settings-sync`, `sheet`, `space`, `view`, `view3d` all remain `later`.

## Verification

- `npm run check T2` (in `app/`): passed (`Build and size: First download: 165.1 of 180 KB`, `Types`, `Tests`, `All rules hold.`).
- `node helper/test.mjs` (repo root): passed (`ok helper + denah CLI tests passed`).
- `app/tests/ai.test.ts`: added explicit tests covering points 1, 2, 3, 4, 5, 6, 7, and 8 alongside all 19 `about.ts` files and section 14 acceptance tasks 1–10.
- Bug found and fixed during round 2 testing: `edit.curveEdge` `rise` sign initially had the opposite sign of `turnOf` in `core/command/list.ts`, and `guide.ts` fell through to `"Unknown topic"` on ambiguous labels; both are now fixed and covered by tests.

## MCP config text (not edited directly)

No Claude Code or Antigravity settings files were modified.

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
