# Relations: how everything holds together

The user, 30 December: "every joinery, like relations between an element with itself and others", and an AI must reach all of it. This page counts for T11, T36, T43 and every tool in `LATER.md`.

## Today
Real relations: wall with wall (joint by material priority, own choice per end), door, window and opening in their wall, gate in its railing, slab along walls, wall under roof, stair opening the floor, dimension on anything. Each is kept in its own way: a link, a host, a setting, or found again from the geometry. **There's no place that lists them**, so neither the user nor an AI can ask "what is this wall joined to, and how?".

## The rule
**Every relation has one form, whoever keeps it:** `from` (element and part), `to` (element and part), `sort`, `how`, and `made`: by itself, by hand, or let go. A module says its relations in data, as it says its parts. Nothing is saved twice: what can be found from the geometry stays found; only what was chosen by hand is saved.

| Sort | Between | What can be chosen (`how`) |
|---|---|---|
| **joint** | wall and wall, beam and beam, beam and column, slab and wall, wall and column, roof and roof | who runs through, by layer too; mitre, butt, apart; gap |
| **own joint** | the element with itself: corners of a chain of walls, a closing corner, edges of a slab, ridge and valley of a roof, flights and landing, the layers where they end or turn round an opening | sharp, round, chamfer; which layer turns in; finish of the end |
| **holds** | door in wall, gate in railing, railing on stair or slab | from which end, distance |
| **stands on, hangs from** | column on footing, stair on slab or beam, wall on slab, beam on column | face, height, offset |
| **stops at** | wall under roof or slab, column under beam | which face, distance |
| **follows** | slab along walls, column on axis, dimension on part, footing under wall | offset |
| **cuts** | stair through floor, opening through wall, element minus element | clearance |

## What must be possible, by hand and by command
1. **List** all relations of an element, a pair, or the whole drawing.
2. **Make, change, let go, and "by itself again"** for each one. One command for each of these, the same for all sorts.
3. **See it:** select an element and its relations show quietly at their place; click one and choose in small pictures. Nothing shows when nothing is selected.
4. **Find what is wrong:** ends that nearly meet, overlaps without a joint, something that stands on nothing, a relation whose other side is gone. Each with the call that repairs it.
5. **Quantities know it:** where two elements share a place, the volume counts once, for the one that runs through.
6. Undo, copy, mirror and moving to another storey keep relations inside the group and let go of the others, without a word lost.

A relation that can't be kept says so with one sentence. A circle can't hang the app.
