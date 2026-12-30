# T4 report — Sections: dimensions that follow, four elevations at once

- **Works & tested:** Section dimensions link to cut edges, seen edges, storey levels, and ±0.00 using `links` + `set.on` + `Part.z` + `Ask.storyOf`, without calling `pictureOf`.
- Clear height 3380 updates to 3580 (text Y +100); raising storey 3500 → 3800 and door 2100 → 2400 updates dimensions automatically.
- Moving the section line past the door keeps 3800 intact, keeps the door dimension dashed (`pen: 'above'`) with `reference-lost`, and undo restores 2400.
- Opening edges (`shape.base === 'hole'`) beat their host wall lintel when clicking the door top, so moving off the door flags `reference-lost` instead of jumping to 0.
- Old unlinked section dimensions open unchanged. Deleting a dimensioned slab, copying storeys, saving, and reopening keep working.
- `elevation.four` places `Depan`, `Samping Kanan`, `Belakang`, and `Samping Kiri` 3000 mm outside the building in one undo step, with numbered suffixes when names exist and a plain refusal on an empty model. Door shows only in `Depan`.
- `text` and `line` gain optional `followStory` (default `Off`, shown inside sections); storey changes move them and turning it off keeps them at their new height.
- **Seen in app (port 5181, light):** Room drawn, `Four elevations` in Section menu created all four Navigator entries and plan markers, `Tampak Depan` rendered cleanly with `±0.00`, and `Text` showed `Follows storey: Off`.
- **Not tried:** Live PDF export and clicking individual section dimensions by hand in the browser (covered by tests in `tests/section.test.ts`).
- **Size & speed:** First download is `181.7 of 188 KB` (+2.7 KB over P1's 179.0 KB; kept under 182 KB after trimming duplicate projection math and sharing `core/stories.ts` helpers). 10 dimensioned sections across 100 walls edit in < 16 ms.
- **Check:** Types ok, 206/206 tests pass, all `check.mjs T4` rules hold.
