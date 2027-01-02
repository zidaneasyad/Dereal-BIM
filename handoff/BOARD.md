# Board

**First of all, asked for by the user on 31 December: [T60](T60.md), how every element is held and moved. Before T58, T52 and new plants. Start from branch `review/d1`: it has the newest plants and handles.**

The whole picture is in [PLAN.md](../PLAN.md). How Claude judges is in [STANDARD.md](STANDARD.md).

**Antigravity builds everything, Claude reviews and merges.** The order is from top to bottom.

| Order | Task | What | Builds on | First download, at most | State |
|---|---|---|---|---|---|
| | T1 | Saving into the Google Drive folder | | | **Accepted**, in the app |
| | T5 | Railings that also make fences and gates | | | **Accepted**, in the app |
| | T2 | My own AI draws in the open app | | 2 KB | Round 2 handed in. **Claude reviews** |
| 1 | T3 | Storeys with a type | | 5 KB | Handed in on `agy/T3`. **Claude reviews** |
| 2 | T8 | New screen and home page. **Taste** | T3 | 3 KB | **Gemini in the cloud**, on branch `cloud`. See [CLOUD.md](CLOUD.md) |
| 3 | T14 | CAD in and out: blocks, drawings under the plan, DWG and DXF. New on 29 December | T8 | 0.2 KB | Ready |
| 4 | T9 | Measuring tape on `M`, Dimension on `J` | | 1 KB | Ready |
| 5 | T4 | Sections: dimensions that follow, four elevations at once | T3 | 1 KB | Ready |
| 6 | T7 | Schedules, and the mezzanine cut-out | T8 | 1 KB | Ready |
| 7 | T10 | Properties you can see: wall, door, window. **Taste** | T8 | 0.5 KB | Ready |
| 8 | T11 | Missing connections: columns on axes, beam ends, railing on stairs, level mark, label | T3, T4 | 2 KB | Ready |
| 9 | T13 | Properties you can see: all other elements | T10 | 0.5 KB | Ready |
| 10 | T12 | Editing in 3D as good as in plan | T3 | 0.5 KB | Ready |

The first download is 163.3 KB now and may be 180. The table adds up to 180, so there is no room to waste. What isn't needed for the first plan on screen is loaded later (`ui/later.ts`, `import()`).

**The next version goes online when the essentials are done (up to and with T15), the user decided on 29 December.**

**Online since 29 December: version `publish-1` on `bim.dereal.cc`, behind the user's own login ([PUBLISH.md](PUBLISH.md)).** Checked from outside: the page and single files lead to the sign-in, `dereal.cc` and `www` still answer.

**Now, 31 December: T47, T46, T48, T7, T10 accepted ([D2](D2-review.md), [D3](D3-review.md)), all in `review/d1`: package 3 is done. Antigravity goes on from [START.md](START.md): walls up to the roof with one click, T11, then T52. Before `review/d1` goes into `cloud`, Claude looks at T50, T51 and the schedules on a sheet and in a PDF. Planting, gutter and foundation come after the essentials.**

**Since 29 December, 11:15: Gemini in the cloud builds the whole queue in [CLOUD.md](CLOUD.md), on branch `cloud`.** T15 leftovers, T16 to T32 in [LATER.md](LATER.md). **T8, T33, T34, T34b accepted (see the review files); T39 (3D below the ground) is next. New: T40 unweld, align, copy with Ctrl; T35 master layouts, T36 stairs on beams and foundation.** How to build the big ones: [COMPLEX.md](COMPLEX.md). Claude audits everything before it reaches `main`. When merging: put `npm run dev` back to port 5180 on this PC only, not open to the network.

T6 doesn't exist.

**1 January 2027: T61 is built, up to and with the shell ([report](T61-report.md)), not reviewed yet. Objects with their back to the wall: done. Being built now: [T62](T62.md) (fixes after the user tried it), then [T63](T63.md) (import engine).**

**2 January: T62 ([report](T62-report.md)), T63 ([report](T63-report.md)) and T58 ([report](T58-report.md)) are built, not reviewed yet. Of T64 the first two themes are built ([report](T64-report.md)); the user looks at them before the other six.**

**After T63: [T64](T64.md), eight themes** with their own icons. The look is decided in [design/themes/moodboard.html](../design/themes/moodboard.html).

**Built, waits for review: [T67](T67.md), the AI link for agents ([report](T67-report.md)),** with the theme cards folded behind Surprise me. Before it: **[T66](T66.md), motion, the pixel light and Surprise me: A and B are built ([report](T66-report.md)), without the turn from 2D to 3D.** Approved on the test page [design/motion/motion.html](../design/motion/motion.html). The other six themes of T64 wait for the user.

**Later, not now: [T65](T65.md):** exploded isometric, sun, land with cut and fill, walking, people and their space. Its first rule counts for every task from now on: AI first, then the screen.

**Before building something new, look whether BimCraft has solved it:** see "Parts from others" in [design/future-tools.md](../design/future-tools.md). Take only what is listed there.
