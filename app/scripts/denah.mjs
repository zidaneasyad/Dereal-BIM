// npm run denah -- <file> <calls.json>: run AI tools headlessly on a project file.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createServer } from 'vite';

const [, , fileArg, callsArg] = process.argv;
if (!fileArg || !callsArg) {
  console.error('Usage: npm run denah -- <project.dbim> <calls.json>');
  process.exit(1);
}

const filePath = resolve(process.cwd(), fileArg);
const callsPath = resolve(process.cwd(), callsArg);
const openMarker = `${filePath}.open`;
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

const raw = existsSync(filePath) ? readFileSync(filePath) : null;
const isGzip = !raw || (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b);
const beforeHash = raw ? sha(raw) : null;
const text = raw ? (isGzip ? gunzipSync(raw).toString('utf8') : raw.toString('utf8')) : null;
const input = JSON.parse(readFileSync(callsPath, 'utf8'));

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root: appDir, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
try {
  const { openHeadless, allModules } = await server.ssrLoadModule('/src/headless.ts');
  const opened = openHeadless(text, allModules(), { singleShot: true });
  if (!opened.ok) { console.error(JSON.stringify(opened, null, 2)); process.exit(1); }
  const { model } = opened;
  const startRev = model.store.rev;

  let out;
  let mutating = false;
  if (Array.isArray(input)) {
    out = await model.ai.run({ calls: input });
    mutating = model.store.rev !== startRev;
  } else if (input && typeof input === 'object' && 'tool' in input) {
    const fn = model.ai[input.tool];
    if (typeof fn !== 'function') throw new Error(`Unknown tool: ${input.tool}`);
    out = await fn(input.input ?? {});
    mutating = model.store.rev !== startRev;
  } else {
    out = await model.ai.run(input);
    mutating = model.store.rev !== startRev;
  }

  if (mutating) {
    if (existsSync(openMarker)) {
      console.error(JSON.stringify({ ok: false, refused: 'user-is-editing', say: `The app has ${fileArg} open (${fileArg}.open exists). Use the live AI link or save a copy.` }));
      process.exit(1);
    }
    const nowHash = existsSync(filePath) ? sha(readFileSync(filePath)) : null;
    if (nowHash !== beforeHash) {
      console.error(JSON.stringify({ ok: false, refused: 'changed-meanwhile', say: `${fileArg} changed since reading. Read it again and retry.` }));
      process.exit(1);
    }
    const nextText = model.toText();
    const outBytes = isGzip ? gzipSync(Buffer.from(nextText, 'utf8')) : Buffer.from(nextText, 'utf8');
    const tmp = `${filePath}.tmp`;
    writeFileSync(tmp, outBytes);
    renameSync(tmp, filePath);
  }

  console.log(JSON.stringify(out, null, 2));
} finally {
  await server.close();
}
