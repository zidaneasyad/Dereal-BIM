# T67 report: theme cards, and an AI at work in the open project

Branch `review/d1`. Commits: `4a876e2` theme cards, `156496b` the six tools, `57ebd4e` connecting and seeing it (parts C and E share their files, so they are one commit), `ea7f5f7` ports, and a last one with the light per style, tests, documents and this report.

## What works, seen in the app

- **Theme cards** appear only after a click on Surprise me.
- **Connecting, on a clean user folder, through stdin:** copied the text, ran its pairing line (half a second), started the helper as an AI program would, the app asked "Test agent wants to work in your projects", one click on Allow. Before Allow, reading and drawing were both refused. After a reload it connected by itself.
- **Drawing through the link:** two rooms with names, a door between them (first tried, then placed), a wall moved 500, another build-up, a curved wall, an axis, a curtain wall, a column, a footing under it, a plant. "The wall near Bath" came back as a question with four candidates. All ten tasks of section 14 pass in the headless test.
- **Seeing it:** dot and tooltip, glow, edge light, card, the tried result as an outline, Stop, Allow again, Undo, two AIs at once, and a lost connection. Looked at working in Light, Dark, Brutalist and Nusantara; the light has the colour of the style. Waiting and asking were seen in Light only, lost and the connected panel in Brutalist only, Stop in Light only.
- **Ports, on 5390 and up:** taken by another program: it says so and asks; "another port this time" opened 5391 and did not remember it; a remembered port is used again; starting twice opens the one that runs.
- **Closed to others:** another website and a false host name are refused (403). The code works once, and five wrong ones end the pairing.

## Changes to shared things

- `contracts.ts`: `say?` added to `AiTools.run`. Nothing changed.
- `core/where.ts` and `core/command/run.ts`: pointing by meaning is active only while an AI call runs. The hand points as before.
- Every module now has an `about.ts`. A new one without it fails a test.
- First download 316.8 KB, was 315.4 KB after part A.

## Not tried

- **No real AI program has used it.** My test agent was a small script. Whether an AI follows the text by itself is the main open question.
- macOS, Edge and Firefox. Node versions other than the one here.
- A new computer whose first port is taken (the rule is there, only the other cases were run).
- Working by hand at the same moment as the AI, in the app. The refusal for an element being edited is there.
- 3D and section while an AI works: glow and card show there, but the marks are drawn in the plan only.
- A code older than 10 minutes, and the 600 ms per line with a long row of calls.
- Motion off while an AI works, and 1280 x 720.

## Good to know

- With an accent colour of your own, the glow in Light and Dark stays blue.
- "Forget this AI" throws the secret away in the browser. The line in the user folder stays and is useless without the other half.
- A second column exactly on top of the first is allowed and not reported, by hand too.
- The Stop button is in the card, which goes away 9 seconds after the last call. After that, Disconnect in the AI panel ends it.

## The copied text in full

`<folder>` stands for the real path, which only the server on this computer fills in. The code is new each time.

```text
I use BIM Studio, a drawing app for architects. It is open on this computer, and I want you to work in the project I have open there, through its local MCP server.

Please connect it now:

1. The helper is this file: <folder>/helper/bim-helper.mjs
   It needs Node.js 22 or newer, and nothing else. It listens only on this computer.
2. Pair it with my window. Run this once, within 10 minutes; the code works one time:
   node "<folder>/helper/bim-helper.mjs" pair XXXX-XXXX-XXXX
3. Add a local MCP server (stdio) named bim-studio to your own configuration:
   command: node
   argument: <folder>/helper/bim-helper.mjs
4. Restart or reload your tools if that is needed to see it, and tell me if I have to do that.
5. I then click Allow in BIM Studio. Until then every tool answers that it isn't allowed yet.

You then have six tools: find, describe, run, look, check, undo. Read the guide first: call describe without a topic, then look. Ask me when something can be read in two ways. Don't change anything in my project before I ask for it.
```

Opened through another server than `scripts/start.mjs` (such as the test address 5190), the page doesn't know the folder, and point 1 asks the AI to look for `helper/bim-helper.mjs` or to ask for it.
