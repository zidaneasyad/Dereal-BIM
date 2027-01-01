# T60 and T61: report, block by block

## T60: box and surface nodes, blue moves, three axes

- Works: corners and edges of the body are blue and take all of it (Move first, then Rotate); its own line is orange and changes it. Something irregular has a dashed box with 8 corners. A corner can be put on any other corner, in plan, section and 3D. `Tab` or `F` takes the other one where both lie on each other, and a small label says which is held.
- Works: moving along X, Y and up and down. Arrow right, left and up lock an axis, the same key frees it, a typed number follows it. In 3D the pointer also finds "up" by itself. Seen in the app with a slab and a turned outline, a column onto a slab corner, 900 up, and a slab in a section.
- Fault of the slab: its nodes stood at the bottom and the top at once; now only at the reference level. Fault of the column: it could only be taken by its centre; now by 8 corners, its foot and its top. The preview in a section showed only what is seen behind; now also what is cut.
- Changed on purpose: the faces of a wall no longer pull it sideways, its own line does. Heights come from the own line in a section. A plant's width is a button on its centre, no longer a corner.
- Missing: a railing has no height of its own and says so when moved up. The edges of a dashed box can be taken but nothing snaps along them. In something with more than 48 corners only the box shows.
- Not tried: more than 50 selected, curved walls in 3D, doors and windows in 3D by their blue corners.
