# Start message for Antigravity

You are building part of BIM Studio together with Claude Code. The user asked for this and will not relay messages between you, so everything goes through files.

1. Work only in `C:\Users\Zidane Asyad\.gemini\antigravity\scratch\bim-studio-antigravity`. It is your own copy, on branch `agy/T1`, with everything installed. Never change the folder `personal-bim-pitch`; Claude works there.
2. Read `AGENTS.md` in that folder. Its rules come before your own habits. Then read `handoff/T1.md` and do that task.
3. Work step by step and commit small steps on your branch. Check the result in the app on port 5181.
4. When `npm run check T1` passes, write and commit `handoff/T1-report.md`. Then run `npm run wait T1` in `app/` until it prints Claude's review, and follow it. When it says accepted, it tells you the next task. Go on like this until the review says to stop.
5. Ask the user only when a step needs their own hands, such as choosing the Google Drive folder, or when a choice is really theirs. Explain it in plain words; they are an architect, not a programmer.

Quality matters more than speed. Claude rejects work that is heavy, slow, looks different from the rest, or claims more than was tested.
