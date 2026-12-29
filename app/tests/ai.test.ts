import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { createAiTools } from '../src/ai/tools';
import { loadAbouts } from '../src/ai/guide';
import type { CommandSpec } from '../src/contracts';
import { band } from '../src/core/geo/band';
import { allModules, openHeadless } from '../src/headless';

const open = () => {
  const r = openHeadless(null, allModules());
  if (!r.ok) throw new Error(r.reason);
  return r.model;
};

describe('about.ts completeness and guide index', () => {
  test('every module has complete about.ts and index is under 60 lines', async () => {
    const m = open(), abouts = loadAbouts();
    for (const [kind, spec] of m.host.modules) {
      const ab = abouts.get(kind);
      expect(ab, `missing about.ts for ${kind}`).toBeDefined();
      expect(ab!.title.length).toBeGreaterThan(0);
      expect(ab!.summary.length).toBeGreaterThan(0);
      for (const s of spec.settings) {
        expect(ab!.settings[s.key], `${kind} missing setting doc: ${s.key}`).toBeDefined();
      }
      for (const c of spec.commands) {
        const doc = ab!.commands[c.name];
        expect(doc, `${kind} missing command doc: ${c.name}`).toBeDefined();
        for (const a of c.args) {
          expect(doc!.args[a.name], `${c.name} missing arg doc: ${a.name}`).toBeDefined();
        }
        expect(doc!.example.cmd).toBe(c.name);
      }
    }
    const index = await m.ai.describe({});
    expect(index.split('\n').length).toBeLessThan(60);
    expect(await m.ai.describe({ topic: 'wall' })).toContain('refLine');
    expect(await m.ai.describe({ topic: 'where' })).toContain('between');
    expect(await m.ai.describe({ topic: 'library' })).toContain('c-ringan-100');
  });
});

describe('section 14 acceptance tasks 1 to 10', () => {
  test('tasks 1 to 8: room, partition, type change, stretch, find, curve, global composite edit, undo', async () => {
    const m = open();

    // Task 1: room clear inside 4000 x 3000, c-ringan-100 (130 mm) -> outer 4260 x 3260 clockwise.
    const t1 = await m.ai.run({
      calls: [{ cmd: 'wall.draw', args: { path: [[0, 0], [0, 3260], [4260, 3260], [4260, 0]], close: true, type: 'c-ringan-100', set: { role: 'exterior' } } }],
    });
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.created).toHaveLength(4);
    expect(m.ai.check({}).issues).toHaveLength(0);
    const [w1, w2, w3, w4] = t1.created.map(x => x.id);
    // Inner face x: w1 inner at 130, w3 inner at 4130 -> 4000 clear.
    const x1 = m.derive.of(w1!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    const x3 = m.derive.of(w3!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    expect(Math.round(x3 - x1)).toBe(4000);
    const y4 = m.derive.of(w4!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[1];
    const y2 = m.derive.of(w2!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[1];
    expect(Math.round(y2 - y4)).toBe(3000);

    // Task 2: partition so left part is 2500 clear (inner face 130 + 2500 = 2630 -> centre 2695).
    const t2 = await m.ai.run({
      calls: [{ cmd: 'wall.draw', args: { path: [[2695, 3260], [2695, 0]], type: 'c-ringan-100', set: { refLine: 'centre' } } }],
    });
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    const w5 = t2.created[0]!.id;
    const w5Left = m.derive.of(w5)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    expect(Math.round(w5Left - x1)).toBe(2500);

    // Task 3: make partition bata merah -> only type changed.
    const t3 = await m.ai.run({ calls: [{ cmd: 'edit.settings', args: { els: w5, type: 'c-merah' } }] });
    expect(t3.ok).toBe(true);
    if (!t3.ok) return;
    expect(t3.changed).toHaveLength(1);
    expect(t3.changed[0]!.fields.map(f => f[0])).toEqual(['type']);

    // Task 4: move right wall 500 out; keep room closed -> clear 4500, neighbours in followed.
    const t4 = await m.ai.run({ calls: [{ cmd: 'edit.stretch', args: { part: `${w3}:middle`, to: { at: `${w3}:middle`, plus: [500, 0] } } }] });
    expect(t4.ok).toBe(true);
    if (!t4.ok) return;
    expect(t4.followed.length).toBeGreaterThanOrEqual(2);
    const x3b = m.derive.of(w3!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    expect(Math.round(x3b - x1)).toBe(4500);
    expect(m.ai.check({}).issues).toHaveLength(0);

    // Task 5: find walls lower than 2000 (add one low wall first, verify find makes no change).
    await m.ai.run({ calls: [{ cmd: 'wall.draw', args: { path: [[1000, 1000], [1800, 1000]], set: { height: 1200, refLine: 'centre' } } }] });
    const revBefore5 = m.store.rev;
    const found = m.ai.find({ where: { find: { kind: 'wall', set: { height: 1200 } } }, fields: ['height'] });
    expect(found.ok).toBe(true);
    if (found.ok) { expect(found.total).toBe(1); expect(found.items[0]!.fields!.height).toBe(1200); }
    expect(m.store.rev).toBe(revBefore5);

    // Task 6: curve top wall 300 outward (left of w2 going east) and confirm turn agrees with radius.
    const t6 = await m.ai.run({ calls: [{ cmd: 'edit.curveEdge', args: { part: `${w2}:edge.0`, rise: 300 } }] });
    expect(t6.ok).toBe(true);
    const f6 = m.ai.find({ where: w2!, fields: ['turn', 'radius', 'length'] });
    expect(f6.ok).toBe(true);
    if (f6.ok) {
      const sh = m.store.element(w2!)!.shape as { pts: readonly (readonly [number, number])[]; turns?: readonly number[] };
      const p = { a: sh.pts[0]!, b: sh.pts[1]!, turn: sh.turns![0]! };
      expect(f6.items[0]!.fields!.radius).toBeCloseTo(Math.round(band.radius(p)! * 10) / 10, 1);
    }

    // Task 7: change c-ringan-100 to 20 mm plaster everywhere (dry run first, then real run = 1 undo step).
    const before7 = m.toText();
    const skins = [{ mat: 'm-plester', t: 20, role: 'finish' }, { mat: 'm-ringan', t: 100, role: 'core' }, { mat: 'm-plester', t: 20, role: 'finish' }];
    const dry7 = await m.ai.run({ dry: true, calls: [{ cmd: 'library.composite', args: { do: 'edit', item: 'c-ringan-100', values: { skins } } }] });
    expect(dry7.ok).toBe(true);
    expect(m.toText()).toBe(before7);
    const real7 = await m.ai.run({ calls: [{ cmd: 'library.composite', args: { do: 'edit', item: 'c-ringan-100', values: { skins } } }] });
    expect(real7.ok).toBe(true);
    if (!real7.ok) return;
    expect(m.toText()).not.toBe(before7);

    // Task 8: undo what AI did last -> file text equals text before.
    const t8 = m.ai.undo({ rev: real7.rev });
    expect(t8.ok).toBe(true);
    expect(m.toText()).toBe(before7);
  });

  test('tasks 9 and 10: door between Dapur and KM opening into KM with hinge near axis 3; ambiguous near KM refuses', async () => {
    const m = open();
    // Outer shell: two adjacent rooms Dapur (left) and KM (right).
    const r = await m.ai.run({
      calls: [
        { cmd: 'wall.draw', args: { path: [[0, 0], [0, 3260], [6260, 3260], [6260, 0]], close: true, type: 'c-ringan-100' } },
        { cmd: 'wall.draw', args: { path: [[3130, 3260], [3130, 0]], type: 'c-ringan-100', set: { refLine: 'centre' } } },
        { cmd: 'grid.draw', args: { path: [[0, 3000], [6260, 3000]], name: '3' } },
        { cmd: 'zone.place', args: { at: [1500, 1500], name: 'Dapur' } },
        { cmd: 'zone.place', args: { at: [4700, 1500], name: 'KM' } },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sharedWall = r.created.find(x => x.kind === 'wall' && x.id === 'w5')?.id ?? r.created.filter(x => x.kind === 'wall')[4]!.id;

    // Task 9: door 800 between Dapur and KM, opening into KM, hinge near axis 3.
    const t9 = await m.ai.run({
      calls: [{
        cmd: 'door.place',
        args: { host: { between: ['Dapur', 'KM'], kind: 'wall' }, hold: 'middle', set: { width: 800, side: { toward: 'KM' }, hinge: { near: 'axis 3' } } },
      }],
    });
    expect(t9.ok).toBe(true);
    if (!t9.ok) return;
    const door = m.store.element(t9.created[0]!.id)!;
    expect((door.shape as { host: string }).host).toBe(sharedWall);
    // Shared wall runs from (3130,3260) down to (3130,0), so KM (x=4700) is on the LEFT, and axis 3 (y=3000) is near START.
    expect(door.set?.side).toBe('left');
    expect(door.set?.hinge).toBe('start');

    // Task 10: door in the wall next to KM (4 walls border KM) -> refuses ambiguous, draws nothing.
    const before10 = m.toText();
    const t10 = await m.ai.run({
      calls: [{ cmd: 'door.place', args: { host: { near: 'KM', kind: 'wall' }, hold: 'middle', set: { width: 800 } } }],
    });
    expect(t10.ok).toBe(false);
    if (!t10.ok) {
      expect(t10.refused).toBe('ambiguous');
      expect((t10.candidates ?? []).length).toBeGreaterThanOrEqual(3);
    }
    expect(m.toText()).toBe(before10);
  });
});

describe('AI safety, look, and find edge cases', () => {
  test('enforces only-by-user, changed-meanwhile, user-is-editing, look text/svg, and empty find note', async () => {
    const m = open();
    // Register a fake ai:'no' command to verify refusal.
    m.commands.specs.set('file.restore', { name: 'file.restore', args: [], scope: 'file', ai: 'no' } as CommandSpec);
    const noAi = await m.ai.run({ calls: [{ cmd: 'file.restore', args: {} }] });
    expect(noAi.ok).toBe(false);
    if (!noAi.ok) expect(noAi.refused).toBe('only-by-user');

    // Empty find returns note.
    const empty = m.ai.find({ where: { find: { kind: 'column' } } });
    expect(empty.ok).toBe(true);
    if (empty.ok) { expect(empty.total).toBe(0); expect(empty.note).toBeTruthy(); }

    // User commit cannot be undone by AI.
    const u = m.commands.run([{ cmd: 'wall.draw', args: { path: [[0, 0], [2000, 0]] } }], { by: 'user' });
    expect(u.ok).toBe(true);
    if (!u.ok) return;
    const wid = u.created[0]!.id;
    const badUndo = m.ai.undo({ rev: m.store.rev });
    expect(badUndo.ok).toBe(false);

    // user-is-editing refuses immediately when editingIds overlaps touched element.
    const busyAi = createAiTools({ store: m.store, derive: m.derive, host: m.host, commands: m.commands, editingIds: () => [wid] });
    const blocked = await busyAi.run({ calls: [{ cmd: 'edit.move', args: { els: wid, by: [100, 0] } }] });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.refused).toBe('user-is-editing');

    // changed-meanwhile refuses on stale basedOn.
    const stale = await m.ai.run({ basedOn: 0, calls: [{ cmd: 'edit.move', args: { els: wid, by: [100, 0] } }] });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.refused).toBe('changed-meanwhile');

    // look as text (~1 line per element) and as SVG picture.
    const txt = await m.ai.look({ as: 'text' });
    expect('text' in txt).toBe(true);
    if ('text' in txt) expect(txt.text.split('\n')).toHaveLength(2);
    const pic = await m.ai.look({ as: 'picture' });
    expect('mime' in pic).toBe(true);
    if ('mime' in pic) { expect(pic.mime).toBe('image/svg+xml'); expect(pic.data).toContain(`data-id="${wid}"`); }
  });
});

async function freePort(): Promise<number> {
  const srv = createNetServer();
  await new Promise<void>(r => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as { port: number }).port;
  await new Promise<void>(r => srv.close(() => r()));
  return port;
}
const hmac = (s: string, msg: string) => createHmac('sha256', s).update(msg).digest('hex');

describe('helper/bim-helper.mjs and denah CLI', () => {
  test('helper checks host/origin, HMAC-pairs, relays MCP tool calls, and proxies a second helper', async () => {
    const port = await freePort();
    const dir = mkdtempSync(join(tmpdir(), 'bim-helper-'));
    const helperPath = resolve('..', 'helper', 'bim-helper.mjs');
    const env = { ...process.env, BIM_HELPER_PORT: String(port), BIM_HELPER_DIR: dir };
    const h1 = spawn(process.execPath, [helperPath], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const h2 = spawn(process.execPath, [helperPath], { env, stdio: ['pipe', 'pipe', 'pipe'] });

    const waitReady = (p: typeof h1) => new Promise<void>((res) => p.stderr.once('data', () => res()));
    await waitReady(h1);
    await waitReady(h2);
    const pair = JSON.parse(readFileSync(join(dir, 'helper-pair.json'), 'utf8')) as { key: string; code: string };
    const secret = pair.code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const url = `http://127.0.0.1:${port}`;
    const origin = 'http://localhost:5181';

    try {
      // Bad origin refused with 403.
      const badOrig = await fetch(`${url}/hello`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
      expect(badOrig.status).toBe(403);

      // Valid hello, wrong proof refused with 403.
      const hello = await (await fetch(`${url}/hello`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'hello', v: 1, key: null, nonce: 'n1' }) })).json() as { sid: string; nonce: string };
      const badProof = await fetch(`${url}/proof`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'proof', sid: hello.sid, nonce: 'n1', mac: '0'.repeat(64) }) });
      expect(badProof.status).toBe(403);

      // Valid HMAC pairing.
      const hello2 = await (await fetch(`${url}/hello`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'hello', v: 1, key: null, nonce: 'n2' }) })).json() as { sid: string; nonce: string };
      const ready = await (await fetch(`${url}/proof`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'proof', sid: hello2.sid, nonce: 'n2', mac: hmac(secret, `client:n2:${hello2.nonce}`) }) })).json() as { m: string; mac: string; token: string };
      expect(ready.m).toBe('ready');
      expect(ready.mac).toBe(hmac(secret, `server:n2:${hello2.nonce}`));

      // Open SSE stream and echo calls back to /reply.
      const sse = await fetch(`${url}/events?token=${ready.token}`, { headers: { origin } });
      const reader = sse.body!.getReader();
      const dec = new TextDecoder();
      let buf = '';
      (async () => {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value);
          for (const chunk of buf.split('\n\n').slice(0, -1)) {
            const line = chunk.split('\n').find(l => l.startsWith('data: '));
            if (!line) continue;
            const call = JSON.parse(line.slice(6)) as { id: number; tool: string };
            await fetch(`${url}/reply?token=${ready.token}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ m: 'reply', id: call.id, output: `ok:${call.tool}` }) });
          }
          buf = buf.split('\n\n').at(-1) ?? '';
        }
      })().catch(() => {});

      const rpc = (proc: typeof h1, msg: object) => new Promise<any>((res) => {
        const onData = (d: Buffer) => { proc.stdout.off('data', onData); res(JSON.parse(d.toString('utf8').trim().split('\n')[0]!)); };
        proc.stdout.on('data', onData);
        proc.stdin.write(JSON.stringify(msg) + '\n');
      });

      const list = await rpc(h1, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
      expect(list.result.tools).toHaveLength(6);
      const r1 = await rpc(h1, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'check', arguments: {} } });
      expect(r1.result.content[0].text).toBe('ok:check');
      // Second helper proxies through first helper.
      const r2 = await rpc(h2, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'look', arguments: { as: 'text' } } });
      expect(r2.result.content[0].text).toBe('ok:look');
      await reader.cancel().catch(() => {});
    } finally {
      h1.kill(); h2.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);

  test('denah CLI updates a project file and refuses when .open marker exists', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bim-denah-'));
    const file = join(dir, 'sample.denah');
    const calls = join(dir, 'calls.json');
    const script = resolve('scripts', 'denah.mjs');
    writeFileSync(calls, JSON.stringify({ calls: [{ cmd: 'wall.draw', args: { path: [[0, 0], [3000, 0]] } }] }));
    const runCli = () => new Promise<{ code: number; out: string; err: string }>((res) => {
      const p = spawn(process.execPath, [script, file, calls], { cwd: resolve('.') });
      let out = '', err = '';
      p.stdout.on('data', d => { out += d; });
      p.stderr.on('data', d => { err += d; });
      p.on('close', code => res({ code: code ?? 1, out, err }));
    });
    try {
      const r1 = await runCli();
      expect(r1.code).toBe(0);
      expect(existsSync(file)).toBe(true);
      expect(gunzipSync(readFileSync(file)).toString('utf8')).toContain('"k":"wall"');

      writeFileSync(`${file}.open`, 'open');
      const r2 = await runCli();
      expect(r2.code).toBe(1);
      expect(r2.err).toContain('user-is-editing');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});
