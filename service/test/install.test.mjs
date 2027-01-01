// The installed layout: runs install.sh's own copy commands, then starts the
// service from the result. The repo folder always has every file; a server only
// has what the installer copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, fork, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('the service starts and every page file is there in the installed layout', { timeout: 30000 }, async (t) => {
  const repo = fileURLToPath(new URL('../../', import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-i-')), rel = path.join(dir, 'rel');
  const sh = fs.readFileSync(path.join(repo, 'install.sh'), 'utf8');
  const copy = sh.split('\n').filter((l) => /^(install|sed) -.*"\$RELEASE_DIR/.test(l));
  assert.ok(copy.length >= 6, 'found the copy commands');
  execFileSync('bash', ['-euc', copy.join('\n')], { env: { ...process.env, SRC: repo.replace(/\/$/, ''), RELEASES: dir, RELEASE_DIR: rel } });
  for (const f of fs.readdirSync(path.join(repo, 'web'))) assert.ok(fs.existsSync(path.join(rel, 'web', f)), `web/${f} is not installed`);
  const comments = (d) => (fs.readFileSync(path.join(d, 'web/napplet.js'), 'utf8').match(/^ *\/\/ /gm) || []).length;
  assert.ok(comments(repo) > 10 && comments(rel) === 0, 'comment lines are not served');
  fs.symlinkSync(path.join(repo, 'service/node_modules'), path.join(rel, 'service/node_modules'));
  execFileSync('npm', ['run', '--silent', 'build'], { cwd: path.join(rel, 'service') });
  const flags = /^ExecStart=\$\{NODE\} (.*dist\/server\.mjs)$/m.exec(sh)[1].split(' ');
  const port = 20000 + Math.floor(Math.random() * 20000);
  const p = spawn(process.execPath, flags, {
    cwd: path.join(rel, 'service'), env: { ...process.env, HIBIKI_OWNER: 'ab'.repeat(32), HIBIKI_SECRET: 'cd'.repeat(32), HIBIKI_DATA: path.join(dir, 'data'), HIBIKI_ORIGIN: 'https://node.example', HIBIKI_PORT: String(port) },
  });
  let err = ''; p.stderr.on('data', (d) => { err += d; });
  const gone = new Promise((r) => p.on('exit', r));
  t.after(async () => { p.kill('SIGKILL'); await gone; fs.rmSync(dir, { recursive: true, force: true }); });
  let j = null;
  while (!j && p.exitCode === null) {
    j = await fetch(`http://127.0.0.1:${port}/hibiki/api/health`).then((r) => r.json()).catch(() => null);
    if (!j) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(j, 'the service stopped at startup: ' + err.slice(0, 400));
  assert.equal(j.version, fs.readFileSync(path.join(repo, 'VERSION'), 'utf8').trim());
  // The two helpers are built beside the service and run on their own (ADR-0015).
  const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'dist/compact.mjs', path.join(dir, 'data/events.db')], { cwd: path.join(rel, 'service'), encoding: 'utf8' });
  assert.match(out, /^compact: /m);
  const file = path.join(dir, 'picture'), stickers = path.join(repo, 'web/stickers');
  fs.copyFileSync(path.join(stickers, fs.readdirSync(stickers)[0]), file);
  const w = fork(path.join(rel, 'service/dist/imgworker.mjs'), { env: { ...process.env, SHARP_IGNORE_GLOBAL_LIBVIPS: '1' } });
  const m = await new Promise((r) => { w.on('message', r); w.on('exit', () => r({ error: 'the worker stopped' })); w.send({ id: 7, file, w: 96 }); });
  w.kill();
  assert.deepEqual([m.id, m.error], [7, undefined]);
});
