// Starts Dereal BIM on this computer: installs and builds when needed, and opens the browser only when the app answers.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const app = join(import.meta.dirname ?? '', '..'), env = process.env;
const stop = (say) => { console.error(`\n${say}\n`); process.exit(1); };
const run = (line, say) => { if (spawnSync(line, { cwd: app, shell: true, stdio: 'inherit' }).status !== 0) stop(say); };
const newest = (dir) => Math.max(...readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? newest(join(dir, f.name)) : statSync(join(dir, f.name)).mtimeMs)));

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) stop(`Your Node.js is version ${process.versions.node}. Dereal BIM needs 22.12 or newer. Get it from https://nodejs.org, then start again.`);

if (!existsSync(join(app, 'node_modules/vite')) && !existsSync(join(app, '../node_modules/vite'))) {
  console.log('First start: getting the parts it needs. This takes a minute or two.');
  run('npm ci --workspaces=false --no-audit --no-fund', "The parts couldn't be downloaded. Check the internet connection, then start again. The lines above say what went wrong.");
}
const built = join(app, 'dist/index.html'), before = existsSync(built);
if (!existsSync(built) || newest(join(app, 'src')) > statSync(built).mtimeMs) {
  console.log('Preparing the app.');
  run('npm run build', "The app couldn't be prepared. The lines above say what went wrong.");
}

function open(port) {
  const url = `http://localhost:${port}`;
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  const exe = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap((p) => roots.map((r) => join(r, p))).find((p) => existsSync(p));
  const [cmd, args] = exe ? [exe, [`--app=${url}`]] : process.platform === 'darwin' ? ['open', ['-a', 'Google Chrome', url]] : [];
  if (cmd) spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  console.log(`\nDereal BIM is running: ${url}\nIf no window opens, type that address in Chrome or Edge.\nKeep this window open while you work. Close it to stop.\n`);
}

// The browser keeps projects per address, so the port I had is the port I get. It is remembered in the user folder.
const FIRST = Number(env.BIM_APP_PORT || 5180), home = env.BIM_HELPER_DIR || join(homedir(), '.dereal-bim'), memory = join(home, 'app-port.json');
const keep = (port) => { mkdirSync(home, { recursive: true }); writeFileSync(memory, JSON.stringify({ port })); };
const remembered = () => { try { const { port } = JSON.parse(readFileSync(memory, 'utf8')); return port >= FIRST && port < FIRST + 20 ? port : null; } catch { return null; } };
const ours = (port) => fetch(`http://localhost:${port}`, { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).then((t) => /<title>(Dereal BIM|BIM Studio)/.test(t), () => false);
const free = async (port) => {
  for (const host of ['127.0.0.1', '::1']) {
    const code = await new Promise((done) => { const s = createServer().once('error', (e) => done(e.code)).listen(port, host, () => s.close(() => done(null))); });
    if (code && code !== 'EADDRNOTAVAIL' && code !== 'EAFNOSUPPORT') return false;
  }
  return true;
};
async function other(not) {
  for (let p = FIRST; p < FIRST + 20; p++) if (p !== not && p !== 5173 && await free(p)) return p;
  stop(`There is no free port from ${FIRST} to ${FIRST + 19}. Close another program, then start again.`);
}

async function serve(port) {
  process.chdir(app);
  const { preview } = await import('vite');
  // Only this server tells the page where the AI helper stands. The path is never part of the app.
  const local = { name: 'bim-local', configurePreviewServer(server) { server.middlewares.use('/bim-local.json', (_, res) => { res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify({ helper: join(app, '../helper/bim-helper.mjs') })); }); } };
  await preview({ root: app, plugins: [local], preview: { host: 'localhost', port, strictPort: true, open: false } }).then(() => open(port), (e) => stop(`The app couldn't start: ${e.message}`));
}

// Who used the app before ports were remembered had the first one.
const had = remembered() ?? (before ? FIRST : null), want = had ?? FIRST;
for (;;) {
  if (await ours(want)) { keep(want); open(want); break; }
  if (await free(want)) { keep(want); await serve(want); break; }
  if (had === null) { const port = await other(want); keep(port); await serve(port); break; }
  console.log(`\nAnother program is using port ${want}, the address where your projects are.\nProjects that are not in a folder stay at that address and come back as soon as the port is free.\n\n  1  Try again (close the other program first)\n  2  Open on another port this time. Those projects are not shown there.\n`);
  const ask = createInterface({ input: process.stdin, output: process.stdout }), choice = await Promise.race([ask.question('Type 1 or 2, then Enter: '), new Promise((done) => ask.once('close', () => done('')))]);
  ask.close();
  if (choice.trim() === '2') { await serve(await other(want)); break; }
  if (choice.trim() !== '1') stop('Nothing was started.');
}
