# BIM Studio

A light BIM drawing app that runs in your browser, on your own computer. Draw plans with real walls, doors, slabs, roofs and stairs, see them in 3D and in section, put them on layouts and make a PDF.

No account, no server, no subscription. Your drawings are files in a folder you choose.

> **Early version.** It works, but parts are missing and there will be mistakes. Keep copies of your work, and don't rely on it alone for a real building.

## What it does

- **Draws with real elements:** walls, doors, windows, gates, openings, columns, beams, slabs, roofs, stairs, railings, rooms, grids and objects. Wall corners join by themselves, and what belongs to a wall follows it.
- **2D, 3D and sections of one model.** Change it in one, and the others follow.
- **Dimensions, text, lines and fills.**
- **Saved views, layouts and PDF** with scales, title block, north arrow and scale bar.
- **Click, move, click.** No hold and drag. Keys and terms are close to Archicad's.
- **Small:** the first download is under 180 KB.

Not there yet: DXF and IFC, and working together on one file. It's made for a desktop with a mouse, not for a phone.

## Use it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer, and Chrome or Edge. Other browsers can't save into a folder.

1. On this page choose **Code**, **Download ZIP**, and unpack it.
2. **Windows:** double-click `Start BIM Studio.cmd`. The first time it needs internet and takes a little longer.

   **Mac and Linux:** in a terminal, in the unpacked folder:

   ```sh
   cd app
   npm ci --workspaces=false
   npm run build
   npx vite preview --port 5180 --strictPort
   ```

3. Open `http://localhost:5180` if it doesn't open by itself.

After the first time it needs no internet. To stop, close the black window.

**Your drawings:** choose a folder once, on your disk or one that is synced, such as Google Drive for desktop. Until you do, drawings are only in this browser, and clearing its data deletes them.

**A newer version:** download it again into a new folder. Your drawings stay where they are.

## The `.dbim` file

One project is one `.dbim` file: compressed text (gzip), in millimetres, meant to open in later versions too. It's this app's own format, not an exchange format, and has nothing to do with the open [dotbim](https://dotbim.net) format (`.bim`). How it's built: [design/architecture.md](design/architecture.md).

## Put it on your own website

`npm run build` makes plain files in `app/dist`, which any web host can serve. `app/wrangler.jsonc` belongs to the author's own site: change the name and address before you use it.

## For builders

TypeScript, Preact and three.js. Every element is one folder in `app/src/modules/`.

```sh
cd app
npm run dev      # http://localhost:3000, also open to your local network
npm run check    # types, tests, size and rules
```

| | |
|---|---|
| How it's built, and why | [design/architecture.md](design/architecture.md) |
| Rules for people and AI agents | [AGENTS.md](AGENTS.md) |
| What comes next | [handoff/CLOUD.md](handoff/CLOUD.md), [design/future-tools.md](design/future-tools.md) |

Made by one architect with AI: Gemini and Claude write the code, Claude reviews it, the architect decides. Ideas and mistakes are welcome under **Issues**. There's no promise of an answer or a date.

## License

[MIT](LICENSE): use it, change it and share it, also for paid work. There's no warranty.

It uses [Preact](https://preactjs.com) and Preact Signals (MIT), [three.js](https://threejs.org) (MIT) and [idb-keyval](https://github.com/jakearchibald/idb-keyval) (Apache 2.0).
