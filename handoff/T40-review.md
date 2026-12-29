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
