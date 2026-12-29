// Starts BIM Studio on this computer: installs and builds when needed, and opens the browser only when the app answers.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const app = join(import.meta.dirname ?? '', '..'), url = 'http://localhost:5180', env = process.env;
const stop = (say) => { console.error(`\n${say}\n`); process.exit(1); };
const run = (line, say) => { if (spawnSync(line, { cwd: app, shell: true, stdio: 'inherit' }).status !== 0) stop(say); };
const newest = (dir) => Math.max(...readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? newest(join(dir, f.name)) : statSync(join(dir, f.name)).mtimeMs)));

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) stop(`Your Node.js is version ${process.versions.node}. BIM Studio needs 22.12 or newer. Get it from https://nodejs.org, then start again.`);

if (!existsSync(join(app, 'node_modules/vite')) && !existsSync(join(app, '../node_modules/vite'))) {
  console.log('First start: getting the parts it needs. This takes a minute or two.');
  run('npm ci --workspaces=false --no-audit --no-fund', "The parts couldn't be downloaded. Check the internet connection, then start again. The lines above say what went wrong.");
}
const built = join(app, 'dist/index.html');
if (!existsSync(built) || newest(join(app, 'src')) > statSync(built).mtimeMs) {
  console.log('Preparing the app.');
  run('npm run build', "The app couldn't be prepared. The lines above say what went wrong.");
}

function open() {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  const exe = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap((p) => roots.map((r) => join(r, p))).find((p) => existsSync(p));
  const [cmd, args] = exe ? [exe, [`--app=${url}`]] : process.platform === 'darwin' ? ['open', ['-a', 'Google Chrome', url]] : [];
  if (cmd) spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  console.log(`\nBIM Studio is running: ${url}\nIf no window opens, type that address in Chrome or Edge.\nKeep this window open while you work. Close it to stop.\n`);
}

const answer = await fetch(url).then((r) => r.text(), () => null);
if (answer?.includes('<title>BIM Studio')) open();
else if (answer !== null) stop('Another program is using port 5180. Close it, then start again.');
else {
  process.chdir(app);
  const { preview } = await import('vite');
  await preview({ root: app, preview: { host: 'localhost', port: 5180, strictPort: true, open: false } }).then(open, (e) => stop(`The app couldn't start: ${e.message}`));
}
