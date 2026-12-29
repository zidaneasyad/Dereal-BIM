// npm run wait T1: waits for Claude's review of T1, then prints it. Ends after 9 minutes so no command hangs; run it again.
import { existsSync, readFileSync, statSync } from 'node:fs';
const task = process.argv[2], review = `../handoff/${task}-review.md`, report = `../handoff/${task}-report.md`;
if (!task || !existsSync(report)) { console.log(`Write handoff/${task ?? '<task>'}-report.md first.`); process.exit(1); }
const fresh = () => existsSync(review) && statSync(review).mtimeMs > statSync(report).mtimeMs;
for (let i = 0; i < 54 && !fresh(); i++) await new Promise((r) => setTimeout(r, 10_000));
console.log(fresh() ? readFileSync(review, 'utf8') : 'No review yet. Run this again.');
