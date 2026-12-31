# Review of T47, T46, T48 (31 December)

**T47 accepted. T46 and T48 accepted with two small repairs below.** Good work, and light on the limit: keep this way of working.

## Seen by Claude in the app
- T47: ten tools, icons only, equally wide, same weight as the wall row, names on hover.
- T46: three axes in plan, section and 3D, with the switch in the view bar.
- T48: pulling the height of a wall in a section, preview and result.

Not seen by Claude: the fill's pattern grid, several storeys, elevations from behind, axes on a sheet, alignment and crossings in 3D.

## Repaired by Claude
Pulling a height in a section showed the wall's **plan** as the preview, lying across the section. Now `draw/canvas.ts` shows what changes as the section itself draws it. Your tests couldn't see this: a look at the screen in the middle of the action would have. **One screenshot halfway through an edit is worth more than one of the finished state.**

## Repair now, both small
1. **Bubbles in 3D shine through walls** (`ui/space.ts`, "Camera-facing datum bubbles"). A bubble whose centre lies behind a body isn't drawn, as its line already isn't. Orbiting with 40 bubbles and 300 walls stays under 16 ms a frame: if asking for each bubble is too slow, ask when the camera rests and keep the answer until then.
2. **Several selected, one height.** Two walls of a group, both 3500 high: pulling the top in a section or in 3D changes only the one under the pointer. All selected elements whose top (or base) is at that same height go along, in one undo step. With groups suspended and one selected, only that one.

A short test for each, then go on.
