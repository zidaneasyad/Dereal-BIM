# Design gaps: research brief

Checked 28 December 2026. "Added size" is compressed download. "Before first line" counts against the 150 KB target; "on demand" does not. Source dates are in brackets; "n.d." means the page shows no date (read 28 December 2026).

## Decision per capability

| Capability | Decision | Why | Added size | Source |
|---|---|---|---|---|
| Smooth corners | Reuse the browser (`corner-shape`) | Built into Chrome and Edge 139+ | 0 | [Edge 139 notes](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/release-notes/139) (Aug 2025) |
| Icons | Extend: Tabler plus about 20 hand-drawn | Best fit, adjustable line weight | about 6 KB (estimate), before first line | [Tabler](https://github.com/tabler/tabler-icons) (25 Dec 2026) |
| Save to Drive | Reuse the File System Access API on the Drive folder | No sign-in on the main PC | 0 | [Chrome](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api) (n.d.) |
| Shortcuts | Install as an app | The app window reserves no keys | 0 | [Chromium source](https://github.com/chromium/chromium/blob/main/chrome/browser/ui/browser_command_controller.cc) (read 28 Dec 2026) |
| Wall joints, offset of lines and arcs | Build | True arcs, small job | a few KB (estimate) | section 5 |
| Area union and subtract | Borrow `@flatten-js/core`, only when needed | Keeps arcs | 25.5 KB, on demand if possible | [npm](https://registry.npmjs.org/@flatten-js/core) (5 Dec 2026) |
| Hit testing | Build (simple loop) | 3,000 boxes is tiny work | 0 | own judgement |
| PDF | Reuse `pdfkit` (trial first) | Embedded fonts, vectors, maintained | roughly 140 KB or more, on demand | [npm](https://registry.npmjs.org/pdfkit) (20 Nov 2026) |
| Interface | Reuse Preact and signals | Small and healthy | about 12 KB, before first line | [npm](https://registry.npmjs.org/preact) (5 Dec 2026) |
| Browser storage | Reuse `idb-keyval`; zip with the built-in `CompressionStream` | Nothing heavy | 1 KB, before first line | [npm](https://registry.npmjs.org/idb-keyval) (8 Jul 2026) |

## 1. Smooth (G2) corners

**Yes.** `corner-shape` works in Chrome and Edge 139+ ([web.dev](https://web.dev/blog/web-platform-08-2025), Aug 2025). It needs a non-zero `border-radius`.

- `superellipse(1)` is an ordinary round corner. `superellipse(2)` is `squircle` ([spec draft](https://drafts.csswg.org/css-borders-4/), n.d.).
- G2 means the curvature has no jump. By the curve's mathematics (my reasoning, not a quoted source), any value above 1 starts with zero curvature, like the straight edge. `round` does not.
- Borders, outlines and shadows follow the shape ([Chrome](https://developer.chrome.com/blog/implementing-corner-shape), 19 Feb 2026). Shadows are a close approximation, not an exact copy.
- Backdrop blur: the spec lists a test for it ([spec source](https://github.com/w3c/csswg-drafts/blob/main/css-borders-4/Overview.bs), read 28 Dec 2026). **Not confirmed** that Chrome and Edge render it correctly. Check by eye.

**Recipe.** I suggest 1.6, softer than `squircle`. Such corners look tighter, so the radius is about 1.4 times a normal one. These are starting values to tune on screen.

```css
.dock, .panel, .btn, .chip { border-radius: var(--r); }
@supports (corner-shape: superellipse(1.6)) {
  .dock, .panel, .btn, .chip { corner-shape: superellipse(1.6); }
}
.dock  { --r: 20px; height: 52px; padding: 8px; }
.panel { --r: 20px; width: 260px; padding: 8px; }
.btn   { --r: 12px; height: 36px; }
.chip  { --r: 8px;  height: 22px; padding: 0 8px; }
.dock, .panel {
  background: rgb(255 255 255 / .72);
  backdrop-filter: blur(20px) saturate(1.6);
  border: 1px solid rgb(0 0 0 / .08);
  box-shadow: 0 8px 24px rgb(0 0 0 / .12), 0 1px 2px rgb(0 0 0 / .08);
}
```

Nested corners: inner radius = outer minus padding. Keep the radius below half the height.

**Fallback:** plain `border-radius`, automatically. Since only Chrome and Edge are targeted, no script or image mask is needed.

## 2. Icons

| Set | Grid and line | Count in current package | Missing, beyond the list below |
|---|---|---|---|
| [Lucide](https://registry.npmjs.org/lucide-static) 1.96.0 (23 Dec 2026), ISC | 24, 2 px stroke, adjustable | 2,537 files (includes aliases) | window, stair, zone |
| [Phosphor](https://registry.npmjs.org/@phosphor-icons/core) 2.1.1 (29 Mar 2024), MIT | 256 canvas, fixed weights incl. light | 1,512 | window, railing |
| [Tabler](https://registry.npmjs.org/@tabler/icons) 3.62.0 (24 Dec 2026), MIT | 24, 2 px stroke, adjustable | 5,750 outline | zone |
| [Iconoir](https://registry.npmjs.org/iconoir) 7.12.2 (4 Nov 2026), MIT | 24, 1.5 px | 1,383 regular | wall, window, stair, railing, slab, zone, move |
| [Material Symbols](https://registry.npmjs.org/@material-symbols/svg-300) 0.51.0 (11 Dec 2026), Apache-2.0 | filled outlines, weight chosen by package | 3,949 names | wall |

**Missing in all five:** grid axis, column, beam, roof, curtain wall, level mark, opening, offset, trim/extend, composites, section marker, elevation marker. Coverage was judged mainly from file names.

**Base set: Tabler**, shown at 20 px with `stroke-width="1.5"`.

- **Use as is:** select (`pointer`), marquee, wall, door, dimension (`ruler-measure`), text (`typography`), label (`tag`), line, fill (`texture`), publish (`file-type-pdf`), move (`arrows-move`), rotate, mirror (`flip-horizontal`), multiply (`copy`), stretch (`arrows-diagonal`), split (`scissors`), corner edit (`border-radius`), pick up (`color-picker`), apply (`brush`), find (`search`), layers and slab (check they differ: `stack-2` for layers), stories (`stairs-up`), materials (`palette`), sheet (`layout`), 2D (`square`), 3D (`cube`), object (`armchair`), undo (`arrow-back-up`), redo (`arrow-forward-up`), stair (`stairs`).
- **Draw by hand (about 20):** grid axis, window (Tabler's is arched), opening, column, beam, slab, zone/room, railing (Tabler's is a picket fence), roof, curtain wall, level mark, section (Tabler's is a dashed box), elevation, offset, trim/extend, composites, profiles, drawing style. Optional: door as a plan swing, wall as a plan cut.

**Drawing rules** ([Tabler guide](https://docs.tabler.io/icons/design-guide), n.d.): 24 × 24 canvas; at least 1 px empty edge; centred strokes, no fills; round caps and joins; `currentColor`. Draw at 2 px like the source and let the app set 1.5. Snap to whole or half pixels; corner radius 2 px (1 px on small shapes), as in [Lucide's guide](https://lucide.dev/contribute/icon-design-guide) (n.d.).

## 3. Saving into Google Drive without sign-in

**It should work, but it is not proven on a Drive folder.**

- The app asks for the folder once and remembers it. In an **installed app**, Chrome 122+ keeps the permission automatically. In a normal tab, you must pick "Allow on every visit" once ([Chrome](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api), n.d.). Permission can still be revoked in settings. Edge behaviour is **not confirmed**.
- Writes appear only when the file is closed ([Chrome](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access), n.d.). Chromium writes a temporary `.crswap` file next to the target, then swaps it in ([guide](https://progressivewebapps.com/capabilities/file-system/), n.d.).
- Streaming puts files on a virtual drive, usable only while Drive is running; mark the folder "available offline". Mirroring keeps a real local folder ([Google](https://support.google.com/drive/answer/13401938?hl=en), n.d.). Mirroring is the safer choice if disk space allows.
- **Not found:** any reliable report about this API on a Drive folder, for locks, temporary files or conflicts. **Not found:** how Drive handles two offline edits of one file.

**Safety rules to build in:** save to browser storage first; write to Drive a few seconds after editing stops; before writing, check the file's date and size against what was last read; if changed, save a second copy and ask; keep dated backups.

**First test (before building on it):** streaming and mirrored folder, installed app, restart the PC, 200 quick saves, edit on two machines offline, look for leftover `.crswap` files.

| | Drive folder | Drive web API with sign-in |
|---|---|---|
| Main PC | No sign-in, no Google project, works offline | Sign-in about hourly in a browser-only app, with a click ([Google](https://developers.google.com/identity/oauth2/web/guides/use-token-model), n.d.) |
| Computer without Drive for desktop | Does not work; install Drive, or download and upload by hand | Works |
| Files it can see | Everything in the folder | With the light `drive.file` permission, only files the app made or you picked; picking a folder does not open its contents ([community report](https://groups.google.com/g/google-apps-script-community/c/3aPYQeoWWSY), n.d.) |

**Effect on the pitch:** make the folder the main route and the API a later extra. Files written through the folder would be **invisible** to a later `drive.file` web app until picked one by one.

## 4. Shortcuts

- **Installed app window:** Chromium's code says no keys are reserved for app windows. The page receives Ctrl+T, Ctrl+N and Ctrl+W, and must cancel the default. If it doesn't, Ctrl+W closes the window. An independent live test agrees ([pull request](https://github.com/NousResearch/hermes-agent/pull/146879), 30 Oct 2026, Linux).
- **Normal tab:** reserved keys include new tab, new window, close tab, close window, reopen tab and tab switching ([list](https://github.com/chromium/chromium/blob/main/chrome/browser/ui/accelerator_table.cc), read 28 Dec 2026). Ctrl+T, N, W never reach the page.
- **Ctrl+D, E, U, F** (bookmark, search, view source, find) are not on that list, so a tab can take them over. **Ctrl+M** has no Chrome action on Windows in that table.
- **Not confirmed:** Edge, whose own code is not public. Ctrl+M is said to mute a tab there. Test all eight keys in Edge.

## 5. Helper libraries

Sizes are compressed main files from jsDelivr, measured 28 December 2026; dependencies noted.

| Library | Size | Last release | Health | Verdict |
|---|---|---|---|---|
| `@flatten-js/core` (union, subtract; keeps arcs; no offset found in its readme) | 25.5 KB | 1.7.1, 5 Dec 2026 | active | Borrow |
| `clipper2-ts` (union, offset; arcs become short lines) | 36 KB | 3.0.1, 17 Dec 2026 | active, small following | Skip |
| `polygon-clipping` (no arcs, no offset) | 7 KB + about 10 KB | 0.15.7, Dec 2023 | quiet | Skip |
| [cavalier_contours](https://github.com/jbuckmccready/cavalier_contours) (arc offset and union; Rust) | not measured | no ready npm package found | updated Oct 2026 | Study for offset logic |
| `flatbush` / `rbush` (spatial index) | 3.3 KB / 2.3 KB + 0.6 KB | Dec 2026 / Aug 2024 | good | Later, only if slow |
| `pdfkit` + `fontkit` | 60 + 78 KB + more dependencies | 20 Nov 2026 | active, many open issues | Reuse, on demand |
| `pdf-lib` + font add-on | about 180 KB + 370 KB | 2021 (font add-on 2020) | stalled | Skip |
| `jspdf` | 108 KB or more | 4.2.1, Mar 2026 | active | Skip |
| `preact` + `@preact/signals` | 5.3 + about 7 KB | Dec 2026 | good | Reuse |
| `idb-keyval` / `idb` | 1 KB / 1.7 KB | Jul / Oct 2026 | good | `idb-keyval` |

Versions and dates: `https://registry.npmjs.org/<name>`.

**Hatches:** draw them as ordinary lines clipped to the shape ([pdfkit clipping](https://github.com/foliojs/pdfkit/blob/master/docs/vector.md)), so screen and PDF share one routine. **Not confirmed:** that pdfkit bundles cleanly for the browser at these sizes. Trial one A3 sheet with an embedded font before committing.
