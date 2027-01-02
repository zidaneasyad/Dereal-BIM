import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

test('pairs once with the right code, never sends it, and lets nobody in without the secret', async () => {
  const env = { ...process.env, BIM_HELPER_DIR: mkdtempSync(join(tmpdir(), 'bim-pair-')), BIM_HELPER_PORT: '47931' }, file = join(process.cwd(), '../helper/bim-helper.mjs'), code = 'ABCDEFGHJKLM';
  const mac = (secret, text) => createHmac('sha256', secret).update(text).digest('hex');
  const post = async (path, body, origin = 'http://localhost:5180') => { for (let i = 0; ; i++) try { const r = await fetch(`http://127.0.0.1:47931${path}`, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; } catch (e) { if (i > 40) throw e; await new Promise((ok) => setTimeout(ok, 50)); } };
  const greet = async (secret, who) => { const h = await post('/hello', { nonce: 'a', ...who }); return { both: `a:${h.nonce}`, r: h.known ? await post('/proof', { sid: h.sid, mac: mac(secret, `page:a:${h.nonce}`) }) : h }; };
  const pair = spawn('node', [file, 'pair', code], { env }), gone = new Promise((ok) => pair.on('exit', ok));
  expect((await post('/hello', { nonce: 'a', code: true }, 'https://example.com')).status).toBe(403);
  expect((await greet('WRONG', { code: true })).r.status).toBe(403);
  const { both, r } = await greet(code, { code: true });
  expect(r.mac).toBe(mac(code, `helper:${both}`));
  expect(await gone).toBe(0);
  const ai = spawn('node', [file], { env });
  ai.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"<b>One"}}}\n');
  expect((await greet(code, { code: true })).r.known).toBe(false);
  expect((await greet('WRONG', { id: r.id })).r.token).toBeUndefined();
  expect((await greet(mac(code, `keep:${both}`), { id: r.id })).r).toMatchObject({ name: 'bOne' });
  ai.kill();
});

test('the link names no element, so a new tool needs no change there', async () => {
  // These kinds are ordinary words too: a text in a message, a line of input, an object, a grid of copies.
  const plain = ['text', 'line', 'object', 'grid'];
  const at = (p) => join(process.cwd(), p);
  const kinds = readdirSync(at('src/modules'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).filter((k) => !plain.includes(k)), named = new RegExp(`['"\x60](${kinds.join('|')})(\\.[a-z]+)?['"\x60]`, 'i');
  for (const f of [...readdirSync(at('src/ai')).map((n) => `src/ai/${n}`), '../helper/bim-helper.mjs', 'src/ui/ai.tsx']) expect(named.exec(readFileSync(at(f), 'utf8'))?.[0], f).toBeUndefined();
});
