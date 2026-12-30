// Shows the size of the first download, compressed. No fixed limit since 30 December 2026: a report explains growth over 10 KB. Counts only what index.html asks for directly, plus static imports.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
console.log(`First download: ${first.toFixed(1)} KB`);

// The page's own small script must be the one the headers allow, or the published app stays without its theme.
const own = [...readFileSync('dist/index.html', 'utf8').replaceAll('\r', '').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
const allowed = readFileSync('dist/_headers', 'utf8');
for (const hash of own) if (!allowed.includes(hash)) { console.error(`public/_headers must allow ${hash}`); process.exitCode = 1; }
