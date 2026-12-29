# The queue and how to work. For Antigravity and for Gemini in the cloud

**Antigravity: read [START.md](START.md) first. You use your own branch `agy/next`, not `cloud`.**

You build BIM Studio, a private BIM drawing app for one architect. **T8, T33, T34, T34b, T39 and T40 are accepted: good work. T35 part A too. Next is T35b.** The user wants everything below built, in this order. Claude audits all of it afterwards, task by task.

## The user pays for every step you take
This part goes before every other rule about testing, here, in `AGENTS.md`, in `STANDARD.md` and in the task files.

1. **Read once.** The task file, then search for the places you need. Don't read whole folders, old reports or a file you have already seen.
2. **Think first, then write.** A plan of at most ten lines, then all changes of one part together. No trying things out to see what happens.
3. **While building: only the test file of what you change,** `npx vitest run tests/<file>`, and only when there is something new to know.
4. **`npm run check` once, at the end of a part.** It fails: fix everything it names together, then run it once more. Timing tests that fail in the crowd are run again alone by the check itself. Only when "Tests again, alone" also fails is something wrong. In the cloud 16 to 20 ms there is the slow machine: write it down, don't work on it, unless your change made it slower.
5. **Look at the running app once for each task,** at its two or three most important points, one picture each at most. Claude does the full round by hand. Don't go looking for more ways to break it.
6. **The same mistake twice: stop.** Undo that piece, write one line in the report, go on. No third try.
7. **Nothing extra:** no tidying of code that works, no second version, no new tests for what is already tested, no long summaries. The report has at most 15 lines.
8. **After each task: push and stop.** Say in one line what is done, and wait. The next one starts when the user says so.

Saving is never a reason to leave out a part silently, to weaken a test, or to write "works" for something you haven't seen. "Not tried" is a good answer.

## Rules that are easy to break
- A finished codebase, not a starting point. **Don't scaffold, rewrite or convert it.** TypeScript, **Preact with signals (not React)**, Vite, our own CSS. No new packages, no Gemini API or other service in the app, no API key in any file.
- Gemini in the cloud: branch `cloud` only. Antigravity: `agy/next` only. Never `main`. Never force.
- Read `AGENTS.md`, `handoff/STANDARD.md` and part C of `handoff/T33.md` once. From T4 on also `handoff/COMPLEX.md`: how to build the complicated ones and the numbers they are checked with. Then per task: its file and only the code it needs. Search `contracts.ts`, don't read it whole.
- Each task file says which files may change. The "at most KB" in it counts too. **0.9 KB are left of the 180, and T35b gives some back:** what isn't needed for the first plan on screen loads later (`ui/later.ts`, `import()`). `app/package.json`, `vite.config.ts` and the root `package.json` stay as they are now. So do `app/scripts/start.mjs` and `Start BIM Studio.cmd`: other people start the app with them.
- "What Claude will do" in a task file is what Claude checks afterwards. Build so that it holds. You try only its two or three most important points yourself.
- Where a task says "wait until accepted" or "Taste": the user has lifted that. Go on.
- **No Firebase**, no login, no database, also when AI Studio offers it. The user hosts on their own Cloudflare: `T37.md`. You prepare, you never deploy.
- Paths on `C:\` and `G:\` are the user's PC. You can't reach them.

## The rhythm, for every task
1. Build it in small steps. The app works after each one.
2. `npm run check` in `app/`: types, tests, size. A failing check is fixed before anything new. Never delete or weaken a test or a limit to pass.
3. Write `handoff/<task>-report.md`, at most 15 lines: what works and was seen, what wasn't tried, what is half done. Honest is better than complete.
4. **Commit and push, with the task's name first: `T9: ...`. One task per push, never two together**, so Claude can take one out without losing the rest.
5. Stop and wait for the user. When something fails twice: undo it and write why in the report.

## The queue
| # | Task | File |
|---|---|---|
| done | T8 new screen, T33 send to layout and right click, T34 and T34b fixes, T39 below the ground, T40 unweld, align, copy | |
| 1 | **T35b Master layouts, corrected:** what I draw on a master is what the sheet shows | `T35b.md` |
| 1c | **T37 Ready to go online** on Cloudflare. Small | `T37.md` |
| 2 | T9 Measuring tape on `M`, Dimension on `J` | `T9.md` |
| 3 | T4 Sections: dimensions that follow, four elevations | `T4.md` |
| 3a | **T42 Rooms label themselves,** in plan and section: name, floor and ceiling level, area, each on or off | `T42.md` |
| 3b | **T38 3D on a layout as lines and fills, no image at all** | `T38.md` |
| 4 | T7 Schedules, mezzanine cut-out | `T7.md` |
| 5 | T10 Properties you can see: wall, door, window | `T10.md` |
| 6 | T11 Missing connections | `T11.md` |
| 6b | **T36 Stairs connect to beam, slab and foundation,** bottom and top | `T36.md` |
| 6c | **T19 Ramp,** beside the stair, with the same kind of settings | `T19.md` |
| 7 | T13 Properties you can see: the rest | `T13.md` |
| 8 | T12 Editing in 3D | `T12.md` |
| 9 | T14 CAD in and out. Take the files from `github.com/getcadcraft/bimcraft`, folder `app/`, the release 0.17 | `T14.md` |
| 10 | T15 Leftovers | `T15.md` |
| 11 | T16 to T32 and T41, my own tools and the last big ones, in the order of the table there | `LATER.md` |

**From T4 on a task is big. One at a time, in the parts you name in your plan, each part its own push.**

**Quality before number.** Ten tasks that hold are worth more than thirty that almost work. Stop cleanly when the budget is nearly used: finish or undo what is open, write the report, push.
