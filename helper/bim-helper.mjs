// Local MCP stdio <-> BIM Studio browser helper. Zero npm packages.
// Listens ONLY on 127.0.0.1:47811 (configurable via BIM_HELPER_PORT for tests).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const PORT = Number(process.env.BIM_HELPER_PORT || 47811);
const HOST = '127.0.0.1';
const DIR = process.env.BIM_HELPER_DIR || join(homedir(), '.bim-studio');
const PAIR_FILE = join(DIR, 'helper-pair.json');
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_ORIGINS = new Set([
  'http://localhost:5180', 'http://localhost:5181',
  'http://127.0.0.1:5180', 'http://127.0.0.1:5181',
  ...(process.env.BIM_APP_ORIGIN ? [process.env.BIM_APP_ORIGIN] : []),
]);

function makeCode() {
  const bytes = randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}
const cleanCode = (c) => String(c || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
const hmac = (secret, msg) => createHmac('sha256', secret).update(msg).digest('hex');
function eqHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function loadPair() {
  mkdirSync(DIR, { recursive: true });
  const read = () => {
    if (!existsSync(PAIR_FILE)) return null;
    try {
      const p = JSON.parse(readFileSync(PAIR_FILE, 'utf8'));
      return p?.key && p?.code ? p : null;
    } catch { return null; }
  };
  const existing = read();
  if (existing) return existing;
  const pair = { key: randomBytes(16).toString('hex'), code: makeCode() };
  try {
    writeFileSync(PAIR_FILE, JSON.stringify(pair, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return pair;
  } catch (e) {
    if (e?.code !== 'EEXIST') throw e;
    const waitBuf = new Int32Array(new SharedArrayBuffer(4));
    for (let i = 0; i < 5; i++) {
      const got = read();
      if (got) return got;
      Atomics.wait(waitBuf, 0, 0, 15);
    }
    throw new Error(`Could not read pairing file ${PAIR_FILE} after concurrent creation.`);
  }
}

const pair = loadPair();
const secret = cleanCode(pair.code);
const allowedHosts = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);

const TOOLS = [
  { name: 'find', description: 'Find elements matching a Where selector, {find:{...}}, or direct filters (kind, type, layer, story, label, thickness, set, inside, hasIssue). Number filters accept {lt,gt,min,max}.', inputSchema: { type: 'object', properties: { where: {}, kind: { type: 'string' }, type: { type: 'string' }, layer: { type: 'string' }, story: { type: 'string' }, label: { type: 'string' }, thickness: {}, set: { type: 'object' }, inside: { type: 'array' }, hasIssue: { type: 'boolean' }, fields: { type: 'array', items: { type: 'string' } }, limit: { type: 'number' } } } },
  { name: 'describe', description: 'Index (<60 lines) when topic omitted, or details for a kind, command, element, "where", "library", or "settings".', inputSchema: { type: 'object', properties: { topic: { type: 'string' } } } },
  { name: 'run', description: 'Run one or more commands as a single undo step (dry:true previews without changing the drawing).', inputSchema: { type: 'object', properties: { calls: { type: 'array', items: { type: 'object', properties: { cmd: { type: 'string' }, args: { type: 'object' } }, required: ['cmd', 'args'] } }, dry: { type: 'boolean' }, basedOn: { type: 'number' }, title: { type: 'string' } }, required: ['calls'] } },
  { name: 'look', description: 'Read the drawing as compact text (one line per element) or an SVG picture.', inputSchema: { type: 'object', properties: { as: { type: 'string', enum: ['text', 'picture'] }, story: {}, around: {}, margin: { type: 'number' }, ids: { type: 'boolean' } }, required: ['as'] } },
  { name: 'check', description: 'Return current issues (overlaps, gaps, holes that do not fit, unclosed rooms).', inputSchema: { type: 'object', properties: { els: { type: 'array' } } } },
  { name: 'undo', description: 'Undo the last step, only when AI made it and rev matches.', inputSchema: { type: 'object', properties: { rev: { type: 'number' } }, required: ['rev'] } },
];

// Active browser session + serialized call queue.
const sessions = new Map(); // sid -> { nonce, helperNonce }
let active = null; // { token, res }
let nextId = 1;
const pending = new Map(); // id -> { resolve, reject, timer }
let callChain = Promise.resolve();

const failPending = (why) => {
  for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new Error(why)); }
  pending.clear();
};

function callBrowser(tool, input) {
  const job = callChain.then(() => new Promise((resolve, reject) => {
    if (!active || !active.res) {
      return reject(new Error(`No BIM Studio window is connected. Click "Connect AI" in the project menu. Pairing code: ${pair.code}`));
    }
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('BIM Studio did not answer within 30 seconds.')); }, 30_000);
    pending.set(id, { resolve, reject, timer });
    active.res.write(`event: call\ndata: ${JSON.stringify({ m: 'call', id, tool, input })}\n\n`);
  }));
  callChain = job.catch(() => {});
  return job;
}

function proxyCall(tool, input) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ tool, input });
    const ts = String(Date.now());
    const mac = hmac(secret, `proxy:${ts}:${body}`);
    const req = httpRequest({
      hostname: HOST, port: PORT, path: '/mcp-proxy', method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-bim-ts': ts, 'x-bim-mac': mac },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode === 200) resolve(parsed.output);
          else reject(new Error(parsed.error || `Proxy error ${res.statusCode}`));
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

let isOwner = true;
const dispatch = (tool, input) => (isOwner ? callBrowser(tool, input) : proxyCall(tool, input));

const readBody = (req) => new Promise((resolve, reject) => {
  let buf = '';
  req.on('data', (c) => { buf += c; if (buf.length > 2_000_000) { req.destroy(); reject(new Error('Body too large')); } });
  req.on('end', () => resolve(buf));
  req.on('error', reject);
});

const send = (res, code, obj, origin) => {
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  }
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
};

const server = createServer(async (req, res) => {
  if (!allowedHosts.has(req.headers.host || '')) return send(res, 403, { m: 'bye', why: 'Forbidden host.' });
  const url = new URL(req.url || '/', `http://${req.headers.host}`);
  const origin = req.headers.origin;

  if (url.pathname === '/mcp-proxy' && req.method === 'POST') {
    const raw = await readBody(req).catch(() => null);
    if (raw === null) return send(res, 400, { error: 'Bad body.' });
    const ts = String(req.headers['x-bim-ts'] || ''), mac = String(req.headers['x-bim-mac'] || '');
    if (Math.abs(Date.now() - Number(ts)) > 60_000 || !eqHex(mac, hmac(secret, `proxy:${ts}:${raw}`))) {
      return send(res, 403, { error: 'Unauthorized proxy.' });
    }
    try {
      const { tool, input } = JSON.parse(raw);
      return send(res, 200, { output: await callBrowser(tool, input) });
    } catch (e) { return send(res, 503, { error: e instanceof Error ? e.message : String(e) }); }
  }

  if (!origin || !ALLOWED_ORIGINS.has(origin)) return send(res, 403, { m: 'bye', why: 'Forbidden origin.' });
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': origin,
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    });
    return res.end();
  }

  if (url.pathname === '/hello' && req.method === 'POST') {
    const raw = await readBody(req).catch(() => null);
    let msg; try { msg = JSON.parse(raw || ''); } catch { return send(res, 400, { m: 'bye', why: 'Bad JSON.' }, origin); }
    if (msg?.m !== 'hello' || msg.v !== 1 || typeof msg.nonce !== 'string') return send(res, 400, { m: 'bye', why: 'Bad hello.' }, origin);
    const sid = randomBytes(12).toString('hex'), helperNonce = randomBytes(16).toString('hex');
    sessions.set(sid, { clientNonce: msg.nonce, helperNonce });
    return send(res, 200, { m: 'pair', sid, nonce: helperNonce, needCode: msg.key !== pair.key }, origin);
  }

  if (url.pathname === '/proof' && req.method === 'POST') {
    const raw = await readBody(req).catch(() => null);
    let msg; try { msg = JSON.parse(raw || ''); } catch { return send(res, 400, { m: 'bye', why: 'Bad JSON.' }, origin); }
    const s = sessions.get(msg?.sid);
    sessions.delete(msg?.sid);
    if (!s || msg?.m !== 'proof') return send(res, 403, { m: 'bye', why: 'Session expired. Try connecting again.' }, origin);
    const want = hmac(secret, `client:${s.clientNonce}:${s.helperNonce}`);
    if (!eqHex(msg.mac, want)) return send(res, 403, { m: 'bye', why: 'Wrong pairing code.' }, origin);
    const token = randomBytes(16).toString('hex');
    const serverMac = hmac(secret, `server:${s.clientNonce}:${s.helperNonce}`);
    if (active) { active.res.end(); active = null; failPending('Replaced by a new connection.'); }
    active = { token, res: null };
    return send(res, 200, { m: 'ready', mac: serverMac, key: pair.key, token }, origin);
  }

  if (url.pathname === '/events' && req.method === 'GET') {
    const token = url.searchParams.get('token');
    if (!active || active.token !== token) return send(res, 403, { m: 'bye', why: 'Invalid session token.' }, origin);
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      'access-control-allow-origin': origin,
    });
    res.write(': connected\n\n');
    active.res = res;
    req.on('close', () => {
      if (active?.token === token) { active = null; failPending('BIM Studio disconnected.'); }
    });
    return;
  }

  if (url.pathname === '/reply' && req.method === 'POST') {
    const token = url.searchParams.get('token');
    if (!active || active.token !== token) return send(res, 403, { m: 'bye', why: 'Invalid session token.' }, origin);
    const raw = await readBody(req).catch(() => null);
    let msg; try { msg = JSON.parse(raw || ''); } catch { return send(res, 400, { m: 'bye', why: 'Bad JSON.' }, origin); }
    const p = pending.get(msg?.id);
    if (p) { clearTimeout(p.timer); pending.delete(msg.id); p.resolve(msg.output); }
    return send(res, 200, { ok: true }, origin);
  }

  if (url.pathname === '/bye' && req.method === 'POST') {
    const token = url.searchParams.get('token');
    if (active?.token === token) { active.res?.end(); active = null; failPending('BIM Studio disconnected.'); }
    return send(res, 200, { ok: true }, origin);
  }

  return send(res, 404, { m: 'bye', why: 'Not found.' }, origin);
});

server.on('error', (e) => {
  if (e && e.code === 'EADDRINUSE') {
    isOwner = false;
    process.stderr.write(`BIM helper: port ${PORT} already active, proxying calls through existing helper.\n`);
  } else {
    process.stderr.write(`BIM helper error: ${e}\n`);
    process.exit(1);
  }
});
server.listen(PORT, HOST, () => {
  process.stderr.write(`BIM helper listening on http://${HOST}:${PORT} | Pairing code: ${pair.code}\n`);
});

// MCP stdio (newline-delimited JSON-RPC 2.0)
const writeRpc = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (method === 'notifications/initialized' || id === undefined) return;
  if (method === 'initialize') {
    return writeRpc({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'bim-studio', version: '0.1.0' },
      },
    });
  }
  if (method === 'ping') return writeRpc({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return writeRpc({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  if (method === 'tools/call') {
    const tool = params?.name, input = params?.arguments ?? {};
    if (!TOOLS.some((t) => t.name === tool)) {
      return writeRpc({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: `Unknown tool: ${tool}` }] } });
    }
    try {
      const output = await dispatch(tool, input);
      const text = typeof output === 'string' ? output : JSON.stringify(output, null, 2);
      return writeRpc({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
    } catch (e) {
      return writeRpc({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }] } });
    }
  }
  return writeRpc({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
});
rl.on('close', () => {
  failPending('Helper closed.');
  if (isOwner) server.close(() => process.exit(0));
  else process.exit(0);
});
