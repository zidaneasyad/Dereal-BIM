// Fails when the first download is over 150 KB compressed. Counts only what index.html asks for directly, plus static imports.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const html = readFileSync('dist/index.html', 'utf8');
const seen = new Set();
const add = (f) => {
  if (seen.has(f)) return;
  seen.add(f);
  if (f.endsWith('.js')) for (const m of readFileSync(`dist/assets/${f}`, 'utf8').matchAll(/(?:from|import)\s*["']\.\/([^"']+)["']/g)) add(m[1]);
};
for (const m of html.matchAll(/assets\/([^"']+)/g)) add(m[1]);
const kb = (f) => gzipSync(readFileSync(`dist/assets/${f}`)).length / 1024;
const first = [...seen].reduce((n, f) => n + kb(f), 0);
for (const f of readdirSync('dist/assets')) console.log(`${seen.has(f) ? 'first ' : 'later '} ${kb(f).toFixed(1).padStart(6)} KB  ${f}`);
console.log(`First download: ${first.toFixed(1)} of 150 KB`);
if (first > 150) process.exit(1);
