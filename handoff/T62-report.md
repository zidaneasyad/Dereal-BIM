# T62 report

## 1 Foundation

- **Piles:** they were there, but as a field "None" at the bottom of a long list. Now pictures at the top of Shape (none, 1 to 6, 9), and a free number below them as soon as there are piles.
- **Pad anchor:** the column's nine points. The anchor is where the column stands: at an edge or corner the pedestal is flush with the plate there, and the plate grows away from it when it's pulled.
- **Strip reference:** outside, centre, inside, as pictures like the wall's. On a side the strip is square and flush with that face of its wall. It can be taken by its dashed edge; then its own line and nodes show.
- **Seen in the app:** pad with 4 piles at a corner anchor, a strip under two walls, its reference moved to the outside, in plan and Iso.
- **Limits:** outside and inside follow the direction of the first wall, so for walls drawn the other way round it's the other picture. Choosing piles doesn't make the plate larger by itself.

## 2 Stairs

- **Plain in plan:** a new choice "Pattern" under Look, none by default, also for stairs in older files.
- **Material:** the concrete body had none at all, it was always concrete. Now it has one, and the materials of treads, carrier and finish are in the panel under Build-up instead of only in the parts window.
- **Curved (point 3):** the stair's line takes the same curve button as a wall's. The going is measured on the walking line and the steps point to the centre. A curve that runs on without a corner gets no landing. Longer or shorter steps run on along the same curve.
- **Seen in the app:** a straight stair curved through a point, preview and result, in plan and Iso; the panel.
- **Tested, not looked at:** straight and then round in one line, flipping, making it straight again.
- **Not tried:** a curved stair with stringers, a railing on it, a hole in the floor above it, a section through it.
- **Limits:** no winders at a corner next to a curve, it gets a landing. The underside is made of short flat pieces, one per step. A turn of more than 340° needs two pieces.

## 3 and 4 Curves and circles

- **Curve button:** works on every line and outline: wall, curtain wall, line, beam, railing, strip foundation, shell, climbing plant, stair, slab, fill, cut-out.
- **No curve, on purpose:** grid axis, section line and dimension (they have to be straight), roof (its planes follow straight edges; round is what the dome and vault are for), zone (takes the shape of its room).
- **Circle as a way of drawing:** centre, then a point or a typed radius. In the panel's row of ways to draw and through `G`, for wall, curtain wall, line, beam, railing, strip foundation, climbing plant, slab, fill, cut-out and stair. On a stair it gives a spiral stair that begins at the pointer.
- **Editing:** whatever node or side of a circle is pulled, it stays a circle with another radius. The panel shows Radius for everything round, and Arc for lines: less than 360 opens it, 360 closes it again.
- **Walls and curtain walls:** a circle is two half round ones. Pulling one side changes both.
- **Seen in the app:** round wall with a typed radius, circle line, spiral stair, in plan and Iso. The others only by test (drawn, pulled, typed radius).
- **Limits:** a fine seam shows in 3D where the two half walls meet. A slab's circle can't be opened. No circle yet for a hole in a slab: draw a square hole and curve its sides. The break line of a tight spiral stair looks crowded near its centre.

## 5 Curtain wall

- **Grid in the panel:** columns and rows (equal, number, fixed, sizes in turn, wave) with their size stand in Shape, under the height; the frame sizes follow right below. Before, they were only in the parts window.
- **Sizes in the picture:** the parts window shows every column width and row height. Click one and type: "Only this one" or "All the same". The rest stays; the last one takes the difference from its neighbour.
- **Handles:** pulling the top edge changes the height, in 3D, section and elevation. A top corner in 3D gives the height first, a lower corner the length. Seen from the front, the two sides change the length. The top edge and the sides work for walls too.
- **Two old faults found on the way:** pulling a height in 3D could catch the preview's own frame, 50 mm beside the pointer. In a section or elevation the height didn't follow the pointer. Both fixed for every element.
- **Seen in the app:** one width changed, height by edge and corner in Iso, height and length in an elevation, preview the same as the result.
- **Not tried:** a wall's new handles, a curtain wall with several corners, sizes together with bars moved by hand.
- **Limits:** changing "Only this one" turns the rule into "sizes in turn", so a longer wall repeats that row of sizes. While pulling a side the field shows what is added, not the whole length. Length from the front only for a straight piece.
- **Check:** all tests pass except the speed of 40 columns and 40 beams on one axis (19 to 30 ms, limit 16). The version from before this work was as slow on the same PC at the same time (23 to 24 ms).

## 6 Surface override

- **Where:** panel, group Look, "Surface", for everything with a body. "Own" by default. With the chain closed one surface covers everything; open it for outside, inside and edges (wall, curtain wall) or top, edges and bottom (the rest). Glass stays glass.
- **What changes:** the colour in 3D, and colour and surface pattern in elevations and 3D documents. Cut hatch, material and quantities stay.
- **Several at once, pipette and syringe:** they are ordinary settings in the group Look, so these carry them, and a tool can have them before drawing.
- **Seen in the app:** a round wall with brick outside and timber inside in Iso, brickwork on it in an elevation, the panel with the chain open.
- **Tested, not looked at:** slab, door, curtain wall, flipped wall, syringe, 3D document with a level cut.
- **Limits:** you choose from the materials; there is no separate list of surfaces. 3D shows colour, not pictures. A wall's own top stays dark as before until "Edges" gets a surface. From a wall to a slab only the edges carry over, because the sides have other names.
- **Check:** all tests pass except three speed tests (200 doors, 300 walls, 40 columns with 40 beams). Run side by side, the version before this step was as slow for the first two.
