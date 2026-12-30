# The queue and how to work. For Antigravity and for Gemini in the cloud

**Antigravity: read [START.md](START.md) first. You use your own branch `agy/next`, not `cloud`.**

You build BIM Studio, a private BIM drawing app for one architect. **T8, T33, T34, T34b, T39 and T40 are accepted: good work. Packages 1 and 2 too. Next is package D, then package 3.** The user wants everything below built, in this order. Claude audits all of it afterwards, task by task.

## The user pays for every step you take
This part goes before every other rule about testing, here, in `AGENTS.md`, in `STANDARD.md` and in the task files.

1. **Read once.** The task file, then search for the places you need. Don't read whole folders, old reports or a file you have already seen.
2. **Think first, then write.** A plan of at most ten lines, then all changes of one part together. No trying things out to see what happens.
3. **While building: only the test file of what you change,** `npx vitest run tests/<file>`, and only when there is something new to know.
4. **`npm run check` once, at the end of a part.** It fails: fix everything it names together, then run it once more. Timing tests that fail in the crowd are run again alone by the check itself. Only when "Tests again, alone" also fails is something wrong. In the cloud 16 to 20 ms there is the slow machine: write it down, don't work on it, unless your change made it slower.
5. **Look at the running app once for each task,** at its two or three most important points, one picture each at most. Claude does the full round by hand. Don't go looking for more ways to break it.
6. **The same mistake twice: stop.** Undo that piece, write one line in the report, go on. No third try.
7. **Nothing extra:** no tidying of code that works, no second version, no new tests for what is already tested, no long summaries. The report has at most 15 lines.
8. **After each task: push, and go straight on with the next one of the package. After the package: stop,** and say in one line what is done. The next package starts when the user says so.

Saving is never a reason to leave out a part silently, to weaken a test, or to write "works" for something you haven't seen. "Not tried" is a good answer.

## Rules that are easy to break
- A finished codebase, not a starting point. **Don't scaffold, rewrite or convert it.** TypeScript, **Preact with signals (not React)**, Vite, our own CSS. No new packages, no Gemini API or other service in the app, no API key in any file.
- Gemini in the cloud: branch `cloud` only. Antigravity: `agy/next` only. Never `main`. Never force.
- Read `AGENTS.md`, `handoff/STANDARD.md` and part C of `handoff/T33.md` once. From T4 on also `handoff/COMPLEX.md`: how to build the complicated ones and the numbers they are checked with. Then per task: its file and only the code it needs. Search `contracts.ts`, don't read it whole.
- Each task file says which files may change. There is no fixed size limit any more, see "Light" in `AGENTS.md`; still, what isn't needed for the first plan on screen loads later (`ui/later.ts`, `import()`). `app/package.json`, `vite.config.ts` and the root `package.json` stay as they are now. So do `app/scripts/start.mjs` and `Start BIM Studio.cmd`: other people start the app with them.
- "What Claude will do" in a task file is what Claude checks afterwards. Build so that it holds. You try only its two or three most important points yourself.
- Where a task says "wait until accepted" or "Taste": the user has lifted that. Go on.
- **No Firebase**, no login, no database, also when AI Studio offers it. The user hosts on their own Cloudflare: `T37.md`. You prepare, you never deploy.
- Paths on `C:\` and `G:\` are the user's PC. You can't reach them.

## The rhythm, for every task
1. Build it in small steps. The app works after each one.
2. `npm run check` in `app/`: types, tests, size. A failing check is fixed before anything new. Never delete or weaken a test or a limit to pass.
3. Write `handoff/<task>-report.md`, at most 15 lines: what works and was seen, what wasn't tried, what is half done. Honest is better than complete.
4. **Commit and push, with the task's name first: `T9: ...`. One task per commit and push, never two mixed**, so Claude can take one out without losing the rest.
5. Go on with the next task of the package, stop after the last. When something fails twice: undo it and write why in the report.

## The queue, in packages
Done: T8, T33, T34, T34b, T39, T40, package 1 (T35 with T35b, T37, T9) and package 2 (T4, T42, T38).

| Package | Tasks, in this order | Files |
|---|---|---|
| **D. Drawings of the best quality. Now, before package 3** | **T55** pipette and syringe. **T50** fast with many elements, surfaces of materials, true curves. **T51** the look: distance, tone, shadow, colour. **T52** section perspective, cut open, lifted apart. **T53** earth and sky. **T54** people and things. **T56** planting: trees and shrubs grown from rules, part 1 right after T51. Read `design/drawing-quality.md` first. **Stop after T51 and T56 part 1 for a review:** the rest builds on it | `T55.md`, then `T50.md` to `T54.md`, `T56.md` |
| **3. Lists and visual properties** | **T47** icons instead of words for the ways to draw. **T46** the grid on every storey, in section, elevation and 3D. **T48** every element is an alignment, in every view. **T7** schedules, mezzanine cut-out. **T10** properties you can see: wall, door, window | `T47.md`, `T46.md`, `T48.md`, `T7.md`, `T10.md` |
| **4. Everything connects** | **T11** missing connections. **T36** stairs on beam, slab and foundation. **T19** ramp. **T13** properties you can see: the rest | `T11.md`, `T36.md`, `T19.md`, `T13.md` |
| **5. Last of the essentials** | **T12** editing in 3D. **T45** slanted column, beam, wall and slab that catch what they reach, sizes that keep their ratio. **T14** CAD in and out; take the files from `github.com/getcadcraft/bimcraft`, folder `app/`, the release 0.17. **T15** leftovers | `T12.md`, `T45.md`, `T14.md`, `T15.md` |
| **6. Open for everybody** | **T43** AI with full control through MCP, a folder for own tools, a guide with which any AI builds one. **T44** tools as modules: pick them in the dock | `T43.md`, `T44.md` |
| Afterwards | **T49** layout editor for masters, then T16 to T32 and T41, my own tools and the last big ones, in the order of the table there | `T49.md`, `LATER.md` |

**Rules for a package**
- One task after the other, never two at once. Each has its own commits (`T9: ...`), its own push and its own report, so Claude can accept one and send back another.
- **Read a task file only when you begin that task.** Not the whole package at the start.
- A task isn't finished until `npm run check` passes. Never start the next one on a failing check.
- When a part doesn't work after two tries: undo it, write it down, go on. **When the next task needs that part, stop there.**
- Low on limit: finish or undo the part you are in, push, stop. In a new session, the reports and `git log` say where to go on.
- Something Claude sent back comes before the next package.

**From T4 on a task is big: build it in the parts you name in your plan, each part its own commit and push.**

**Quality before number.** Ten tasks that hold are worth more than thirty that almost work. Stop cleanly when the budget is nearly used: finish or undo what is open, write the report, push.
