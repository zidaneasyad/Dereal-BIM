# T40 review

## Part A, walls let go: accepted
29 December. Good work, and the report is short and honest: keep it like this.

**Seen by hand,** dark, 1280 x 720: a loose wall pulled from its corner, the neighbour stays, both ends close cleanly, the door comes along. A group's corner still moves both walls. The same for a loose wall in 3D. Undo right. The highlight costs about 1 ms with 300 walls.
**Not tried by me:** suspended groups, "Move with its neighbours", beams, railings and lines (your tests cover them), light theme.

**Changed by Claude:** Round, Chamfer and Remove this node were gone at a loose corner. The brief was unclear there: these three always mean both walls, so they work everywhere two walls meet, grouped or not. One test added.

**Checks:** types and build fine, all tests pass except one timing test: moving a wall with 900 walls on three storeys takes 15 to 24 ms here, and took 16 to 19 ms before part A. So it isn't from this part, but the limit of 16 is really at the edge. On the list of T15; don't work on it now.

## Take along in part C
- In 3D the Distance box covers the node's palette right after the click. Both must be free.

## For next time
- Start the commit message with "T40: part B, ...".

---

# Parts B and C: accepted
29 December. Very good work: it feels like Archicad, and the report is exact about what was and wasn't tried.

**Checks:** types, build, all 186 tests, 177.6 of 180 KB. Three marks cost nothing measurable: under 1 ms with 300 walls.

**Seen by hand,** dark, 1280 x 720:
- Marks on two corners: level line, then the crossing of both. With Shift: onto a slanted wall, and level with a wall's end, exactly 5000.
- Ctrl held: copy, with plus and "Copy". Ctrl + click twice. Ctrl tapped, `1500`, `Enter`: exactly 1500. A door copied along its own wall, in 3D.

**Not tried by me:** marks in 3D, sections, trace and on layouts; views copied on a layout; rotating and mirroring with Ctrl (tested by your tests); the palette next to the Distance box in 3D (you measured it); light theme.

**Changed by Claude:**
- `Ctrl+Z` and `Backspace` while placing copies went to what I did before, which could take away the very wall being copied. They now take back the last copy. In a test.
- At a crossing of a wall with an alignment line, the dotted line ended at the pointer. It ends at the crossing now.

## For next time
- **2.4 KB are left in the first download,** and many tasks follow. New panels, windows and rare tools go through `ui/later.ts` or `import()`. Name the size in every report.
