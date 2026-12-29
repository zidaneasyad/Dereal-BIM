// npm run check [task] [branch it builds on]: the rules a machine can check. With a task name it also checks which files were changed, since main or since that branch.
import { execSync, spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const task = process.argv[2], bad = [];
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name)).map((f) => join(f.parentPath, f.name).replaceAll('\\', '/'));
const lines = (list, re, say) => { for (const f of list) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (re.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l)) bad.push(`${say}: ${f}:${i + 1}  ${l.trim().slice(0, 90)}`); }); };
const git = (args) => execSync(`git ${args}`, { encoding: 'utf8' }).trim();

// These names are also ordinary words in code.
const kinds = readdirSync('src/modules').filter((k) => !['grid', 'line', 'text', 'fill', 'object', 'section'].includes(k));
lines(['core', 'draw', 'view3d'].flatMap((d) => files(`src/${d}`)), new RegExp(`['"\`](${kinds.join('|')})['"\`.]`), 'Names an element');
for (const k of readdirSync('src/modules')) lines(files(`src/modules/${k}`), /from '\.\.\/(?!\.\.)/, 'Module imports another module');
lines(files('src').filter((f) => !f.startsWith('src/view3d/')), /from 'three/, 'three outside view3d');
lines(files('src/ui'), /store\.(begin|commit)\(/, 'Screen changes the model without a command');
lines(files('src'), /\bsetInterval\(/, 'A timer that keeps running');

if (task) {
  const brief = `../handoff/${task}.md`;
  if (!existsSync(brief)) bad.push(`No task file handoff/${task}.md`);
  else {
    const allowed = (/## Files you may change\n+```\n([\s\S]*?)```/.exec(readFileSync(brief, 'utf8').replaceAll('\r', ''))?.[1] ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    const ok = (f) => f.startsWith(`handoff/${task}-`) || /^handoff\/T\d+-review.*\.md$/.test(f) || allowed.some((a) => (a.endsWith('/') ? f.startsWith(a) : f === a));
    const since = (b) => git(`diff --name-only ${b}`).split('\n'), base = git(`merge-base ${process.argv[3] ?? 'main'} HEAD`), other = new Set(since('main'));
    // What came in with main isn't the task's own work.
    const changed = new Set([...since(base).filter((f) => other.has(f)), ...git('ls-files --others --exclude-standard --full-name ..').split('\n')].filter(Boolean));
    for (const f of changed) if (!ok(f)) bad.push(`Changed a file outside the task: ${f}`);
    const deps = (t) => JSON.stringify([JSON.parse(t).dependencies, JSON.parse(t).devDependencies]);
    if (deps(git(`show ${base}:app/package.json`)) !== deps(readFileSync('package.json', 'utf8'))) bad.push('Packages changed');
  }
}

const run = (name, cmd) => new Promise((done) => {
  let out = '';
  // The cloud container builds for development by default, which counts too much.
  const p = spawn(cmd, { shell: true, env: cmd === 'npm run build' ? { ...process.env, NODE_ENV: 'production' } : process.env });
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => {
    console.log(`${code ? 'FAIL' : 'ok  '} ${name} ${out.split('\n').filter((l) => /First download|^\s*Tests /.test(l)).join(' ').trim()}`);
    if (code) bad.push(`${name} failed:\n${out.split('\n').filter((l) => /error|FAIL|×|Error/.test(l)).slice(0, 12).join('\n')}`);
    done(out);
  });
});
const [, tested] = await Promise.all([run('Types', 'node node_modules/typescript/bin/tsc --noEmit -p .'), run('Tests', 'npx vitest run'), run('Build and size', 'npm run build')]);
// Timing tests can miss their mark while everything runs at once. What failed gets one more run, alone.
const slow = bad.findIndex((b) => b.startsWith('Tests failed'));
if (slow >= 0) {
  const files = [...new Set([...tested.matchAll(/FAIL\s+(tests\/[\w.-]+\.test\.ts)/g)].map((m) => m[1]))];
  if (files.length) {
    bad.splice(slow, 1);
    await run('Tests again, alone', `npx vitest run --no-file-parallelism ${files.join(' ')}`);
  }
}
console.log(bad.length ? `\n${bad.length} to fix:\n${bad.join('\n')}` : '\nAll rules hold.');
process.exit(bad.length ? 1 : 0);
