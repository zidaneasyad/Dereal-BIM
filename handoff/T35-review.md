# T35 review
29 December. **Part A accepted. Parts B and C sent back: [T35b.md](T35b.md).**

**Checks:** types, build, all 194 tests, 179.1 of 180 KB.

**Good:** the built-in frame is data and old layouts keep it exactly; that test compares with the old code line by line, as it should. The commands, deleting a master in use, the fields, and numbering by master are well thought out. The report is honest about what wasn't tried.

**Why B and C come back.** One master with a curve, a medium line, a hatch, two rows of text and a logo; one layout with it. Seen in the dark theme, 1280 x 720:

| On the master | On its layout |
|---|---|
| Curved line | **Straight line** |
| Hatched fill, shown as a **black box** | **Plain grey box** |
| Text in two rows, almost **white on white** | One row, with the `\|` in it: `Baris satu\|Baris dua` |
| Logo, only after leaving the master and coming back | **No logo** |
| Line with pen "medium" from the tool | Thin: the new `width` wins over the pen |

All five have one cause: `masterOps` is a second drawing of lines, fills and texts beside the one the app already has. The task asked for one.

**Also:**
- A logo can't be moved, sized or held to a corner.
- "Save as standard" brings the master into a new project, but its first layout still gets the built-in one.
- A pasted master may point to a picture on the internet. Opening it would call that address.
- Ordinary texts in plan got a switch "On paper" that does nothing there; lines got width and colour that do nothing in plan.
- `draw/canvas.ts` imports from `ui/`. Drawing never knows the screen.

**Not tried by me:** PDF with a logo, changing to a master with a smaller drawing area, deleting a master in use, copy and paste between projects. Your tests cover the middle two.
