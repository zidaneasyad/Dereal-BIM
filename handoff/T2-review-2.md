# T2 review, second part: ALMOST THERE

A fresh small AI did the ten tasks with only your guide, headless. Done without help: 1, 2, 3, 4, 6, 9, and 10 (it was asked, nothing was guessed). Not: 5 (only by inference), 7, 8. That's a very good result. Do these points right after T5, on `agy/T2` with `main` merged in, then write `handoff/T2-report.md` again and wait with `npm run wait T2`.

1. **An unknown filter must never return an empty list.** `find` with `set: {height: {lt: 2000}}` answered 0 without a word, which reads as "none". Support `lt`, `gt`, `min`, `max` for numbers, refuse anything unknown, and say what works.
2. **Task 7 failed:** "change bata ringan 100 to 20 mm plaster everywhere". The AI looked for a composite called "plaster 20 mm". The guide needs one clear example of changing the skins of a composite (`library.composite`), under words such as "plaster", "layers", "thickness everywhere".
3. **Accept the obvious form:** `find {kind: "wall"}` answered "undefined doesn't name elements". Take `kind`, `set`, `type`, `layer` directly as well. No message may ever contain "undefined".
4. **`describe` must find what is meant:** an element id or label ("w2", "W-002") gives that element with its values and parts; a short name ("curveEdge") gives the command.
5. **Argument names:** when one is wrong, name the right one in the refusal ("edit.curveEdge takes `part`, such as \"W-002:middle\"").
6. **Undo without a browser:** every call starts anew, so there is nothing to undo. Say exactly that, and mention `dry`.
7. **Numbers that answer the question:** after `edit.curveEdge` give radius and rise; `find` for a wall gives length, height and thickness.
8. `look` as a picture is about 20 KB of text: say so in the guide and recommend `text` first.

Add a test for 1, 3, 4 and 6. Claude repeats the ten tasks with another fresh AI and then merges.
