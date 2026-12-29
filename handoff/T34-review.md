# Review of T34, 29 December

**Accepted. Five small points below, first in the next push (T34b), then T35.** Checks: types, 161 tests, 173.9 of 180 KB. No packages, no keys; the one changed test follows the new names.

**Tried by hand** at 1280 x 720, dark: menu on a wall (12 lines), `Esc` on a layout, `W` on a layout, plan + section + perspective on one A3, undo and redo of each, new project beside a filled one, a project emptied and left within a blink (the last change was saved), a project whose file is gone.
**Not tried:** a real Drive failure, the menu in 3D, a view placed by hand staying put, light theme.

Good: one undo per action, clean names, tidy rows, and an unreadable file never becomes an empty project. The report is honest and clear.

## T34b
1. **The perspective is cut off in its frame.** A room seen from above loses its lower corner. `extent()` in `sheet/view.ts` measures a parallel picture and adds 15 %; in perspective what is near is bigger. Project the corners with the real camera (same distance and opening as `view3d/cameras.ts`) and fit that. T38 needs the same numbers. *Check:* a room 8 x 6 m, 3.5 high, from 238 and 32 degrees, and one 30 x 6 m from low: everything inside, about 5 mm free all round.
2. **The message is behind the home page.** Click a project that can't be read: nothing seems to happen, because `#home` covers `#say`. Show it above.
3. **Views change scale without a word.** With the perspective added, plan and section went from 1:50 to 1:100. Keep their scale when it's possible in another arrangement: make the perspective smaller first, it has no scale. If it can't be avoided, say it: "Plan and section are now 1:100, so all three fit on A3."
4. **"Open a plan to draw." stays** after `Esc` and undo, without its button. The sentence goes with its button, at the next click or key.
5. `Add here ▸` with only door and window: put both straight in the menu when it stays within 12 lines. That's the most used one.

Your container calls another `tsc`: the check now uses the project's own.
