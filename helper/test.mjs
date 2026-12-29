// Integration check for helper/bim-helper.mjs and app/scripts/denah.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const helperPath = join(here, 'bim-helper.mjs');
const appDir = resolve(here, '..', 'app');
const hmac = (s, msg) => createHmac('sha256', s).update(msg).digest('hex');

async function freePort() {
  const srv = createNetServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  await new Promise((r) => srv.close(() => r()));
  return port;
}

// 1. Helper: origin/host check, HMAC pairing, SSE call/reply, MCP stdio, second-helper proxy.
{
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'bim-helper-'));
  const env = { ...process.env, BIM_HELPER_PORT: String(port), BIM_HELPER_DIR: dir };
  const h1 = spawn(process.execPath, [helperPath], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const h2 = spawn(process.execPath, [helperPath], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const ready = (p) => new Promise((r) => p.stderr.once('data', () => r()));
  await Promise.all([ready(h1), ready(h2)]);
  const pair = JSON.parse(readFileSync(join(dir, 'helper-pair.json'), 'utf8'));
  const secret = pair.code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const url = `http://127.0.0.1:${port}`, origin = 'http://localhost:5181';
  try {
    assert.equal((await fetch(`${url}/hello`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' })).status, 403);
    const h = await (await fetch(`${url}/hello`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'hello', v: 1, key: null, nonce: 'n1' }) })).json();
    assert.equal((await fetch(`${url}/proof`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'proof', sid: h.sid, nonce: 'n1', mac: '0'.repeat(64) }) })).status, 403);
    const h2x = await (await fetch(`${url}/hello`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'hello', v: 1, key: null, nonce: 'n2' }) })).json();
    const ok = await (await fetch(`${url}/proof`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'proof', sid: h2x.sid, nonce: 'n2', mac: hmac(secret, `client:n2:${h2x.nonce}`) }) })).json();
    assert.equal(ok.m, 'ready');
    assert.equal(ok.mac, hmac(secret, `server:n2:${h2x.nonce}`));

    const sse = await fetch(`${url}/events?token=${ok.token}`, { headers: { origin } });
    const reader = sse.body.getReader(), dec = new TextDecoder();
    let buf = '';
    (async () => {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value);
        for (const chunk of buf.split('\n\n').slice(0, -1)) {
          const line = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const c = JSON.parse(line.slice(6));
          await fetch(`${url}/reply?token=${ok.token}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'reply', id: c.id, output: `ok:${c.tool}` }) });
        }
        buf = buf.split('\n\n').at(-1) ?? '';
      }
    })().catch(() => {});

    const rpc = (p, msg) => new Promise((r) => {
      const on = (d) => { p.stdout.off('data', on); r(JSON.parse(d.toString('utf8').trim().split('\n')[0])); };
      p.stdout.on('data', on);
      p.stdin.write(JSON.stringify(msg) + '\n');
    });
    assert.equal((await rpc(h1, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.length, 6);
    assert.equal((await rpc(h1, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'check', arguments: {} } })).result.content[0].text, 'ok:check');
    assert.equal((await rpc(h2, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'look', arguments: { as: 'text' } } })).result.content[0].text, 'ok:look');
    await reader.cancel().catch(() => {});
  } finally {
    h1.kill(); h2.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

// 2. CLI: writes new .denah and refuses when .open marker exists.
{
  const dir = mkdtempSync(join(tmpdir(), 'bim-denah-'));
  const file = join(dir, 'sample.denah'), calls = join(dir, 'calls.json');
  writeFileSync(calls, JSON.stringify({ calls: [{ cmd: 'wall.draw', args: { path: [[0, 0], [3000, 0]] } }] }));
  const runCli = () => new Promise((res) => {
    const p = spawn(process.execPath, [join(appDir, 'scripts', 'denah.mjs'), file, calls], { cwd: appDir });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => res({ code: code ?? 1, out, err }));
  });
  try {
    const r1 = await runCli();
    assert.equal(r1.code, 0, r1.err);
    assert.ok(existsSync(file));
    assert.ok(gunzipSync(readFileSync(file)).toString('utf8').includes('"k":"wall"'));
    writeFileSync(`${file}.open`, 'open');
    const r2 = await runCli();
    assert.equal(r2.code, 1);
    assert.ok(r2.err.includes('user-is-editing'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
console.log('ok helper + denah CLI tests passed');
