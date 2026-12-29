# Installations: electrical and plumbing

The user, 29 December: every lamp has its dependencies, its power and its switch, connected by 2D lines. **Those lines are the cable system, not ordinary lines.** What isn't set is flagged. Schedules count the cable with its waste. Plumbing works the same way, also for a WC or basin that is an object. No 3D of cables or pipes: the diagram and its data. The gutter is something else: a visible, designed part with a real 3D body.

**For later.** T24 builds the shared base and electrical, T41 adds plumbing on that base.

## The shared base (T24, first commit)
- **Point:** something with connections: lamp, switch, socket, panel, basin, WC, tank. **Run:** the connection between two points. **System:** the group or line they belong to.
- A point says what it **needs** and what it **gives**. Everything else follows from that: what is missing, what belongs together, the diagram, the amounts.
- Use what is there: `links`, `PartRef` and `linkedBy` in `contracts.ts` were made for this. A point offers its connections as an ability, so no module names another.
- **Any object can get connections:** a section "Connections" in its panel, with ready sets (WC, basin, shower, sink, washing machine, pump, water heater, AC). An object can have both water and power. Old objects simply have none.
- **A run is an element of its own**, never a 2D line with a tag: chosen, bent, moved and deleted like others, and it can't hang loose. Move a point and the run follows. Its corners can be changed by hand and stay.
- **Making it:** click a point, click the next, go on; `Esc` ends. Or choose many lamps, then "Connect to switch…" and click the switch. Only points that fit light up.
- **What is missing** has a small quiet mark in the plan, one sentence in the panel ("No switch yet"), and is in one list, where a click goes there. It never blocks and never prints. "Not needed" is a choice, for example for a lamp with its own switch.
- Copy a room: the copy is connected within itself. What came from outside is missing and flagged, never quietly joined to the old one.
- Delete a point: its runs go too, the others are flagged. One undo brings back all.
- Each installation is a layer of its own, with a ready combination, so the plans "Listrik", "Air bersih" and "Air kotor" are one click. Architecture stays thin and grey underneath.

## Length: not the line on paper
The drawn line is a symbol, often a curve. **The amount comes from a real way:** up from the switch, along the ceiling, down to the lamp.
- Real length = way in plan, square along the walls or straight (a choice per system), plus the rises from the heights of both ends to the height where it runs.
- Then allowance per connection (mm) and **waste (%)**. Both are fields of the user, shown as separate columns: net, allowance, waste, to order. Order in rolls or bars when a length is given.
- An estimate, and the schedule says so.
- *Check:* switch at 1200, lamp at 2800, run at 3000, 4000 apart in plan: 1800 + 4000 + 200 = 6000. Waste 10 %: 6.60 m. Move the lamp 500 further: 6500.

## Electrical (T24)
- **Points:** lamp, switch (single, double, two-way, cross), dimmer, sensor (movement, daylight, timer), socket (single, double, outside, floor), fixed appliance, panel with groups. Lamps may be placed as a row or grid, and follow a ceiling when there is one.
- **Needs:** lamp: power and a control. Switch, dimmer, sensor: power and at least one lamp. Socket and appliance: power. Group: a panel. Panel: the supply. Through a switch, a lamp gets its power as well: nobody sets that twice.
- Two-way: one lamp, two switches. Sensor and switch together: both are named.
- Choose a switch: its lamps light up, and the other way round.
- A dimmer with a lamp that can't be dimmed is flagged, if the lamp says so.
- **Run:** kind of cable, number of wires, size, conduit. Typed by the user or from their own list.
- **Diagram** of the panel, drawn by itself from the same links: groups, what is on them, total watts from the values given. It can go on a layout.
- **Schedules:** lamps, sockets and switches; groups with watts; cable per kind.

## Plumbing (T41)
- **Three systems, never mixed:** clean water (cold, hot), waste water (from basins and floors), soil (from WCs). Each its own line type and letter, so it also reads in black and white.
- **Sources:** meter, well with pump, roof tank, heater. **Ends:** septic tank, soakaway, control box, city drain.
- **Needs:** WC: cold in, soil out. Basin, sink, shower: cold in, waste out, hot if wanted. Floor drain: waste out. Heater: cold in, hot out, and power. Pump: water and power: the link with T24.
- Waste and soil have a direction and a **fall** in %. The level at the end is calculated. No fall given, uphill, or lower than its end: flagged.
- **Risers** go from storey to storey as a point with the same place on each floor, named in the plan. An amount counts them once.
- **Run:** kind, diameter, fall. Bends, tees and valves are counted from the drawing.
- **Diagram:** simple isometric scheme of one system with diameters and levels, drawn by itself. It's a drawing, not a 3D model.
- **Schedules:** pipe per kind and diameter with waste, fittings, sanitary objects.
- The rainwater tool (T25) stays separate. Its downpipe can end in the same drain or soakaway, and that's the only thing they share.

## Rules
- No standard, load, pipe size or fall made up: a source, or an empty field. Results carry "Check by an engineer".
- Loaded only when it's used. A house with 60 points and 80 runs moves as fast as without them.
- Not in it: strength of current, pressure, protection, 3D bodies, clashes with pipes.
