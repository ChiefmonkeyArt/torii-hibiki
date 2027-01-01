// The coordinator's nightly copies (ADR-0023), with stand-in storage and relays.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { generateSecretKey } from 'nostr-tools/pure';
import { bytesToHex } from '@noble/hashes/utils.js';
import { groupCopy } from '../src/groupcopy.ts';
import { relay } from './relay.mjs';

async function store() {
  const has = new Map(), s = http.createServer(async (q, r) => {
    const x = q.url.slice(1), a = q.headers.authorization && JSON.parse(Buffer.from(q.headers.authorization.slice(6), 'base64'));
    if (q.method === 'PUT') { const p = []; for await (const c of q) p.push(c); const b = Buffer.concat(p), h = createHash('sha256').update(b).digest('hex'); if (!a?.tags.some((t) => t[1] === h)) { r.writeHead(401); return r.end(); } has.set(h, b); return r.end('{}'); }
    if (!has.has(x)) { r.writeHead(404); return r.end(); }
    if (q.method === 'DELETE') has.delete(x);
    r.end(q.method === 'GET' ? has.get(x) : undefined);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { has, url: 'http://127.0.0.1:' + s.address().port, close: () => { s.closeAllConnections(); s.close(); } };
}

test('copies here and away, locked, three kept; a new server with the saved key gets the newest back', { timeout: 60000 }, async (t) => {
  const a = await store(), b = await store(), r = await relay(), was = process.cwd(), root = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-')), said = [];
  t.after(() => { process.chdir(was); a.close(); b.close(); r.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const env = { CORDN_SERVER_PRIVATE_KEY: bytesToHex(generateSecretKey()), COPY_SERVERS: a.url + ' ' + b.url, COPY_RELAYS: r.url }, run = (o) => groupCopy({ ...env, ...o }, (s) => said.push(s)), on = () => JSON.parse(fs.readFileSync('status.json', 'utf8')).on;
  process.chdir(root);
  const db = new DatabaseSync('cordn.sqlite'); db.exec("CREATE TABLE m (v TEXT); INSERT INTO m VALUES ('a readable word')");
  await run(); assert.equal(on(), 2, said.join()); assert.equal(a.has.size, 1);
  assert.ok(![...a.has.values()].some((x) => x.includes('readable')) && !JSON.stringify(r.evs).includes(a.url), 'nothing readable leaves');
  await run(); assert.equal(a.has.size, 1, 'nothing new, nothing sent');
  a.has.clear(); await run(); assert.equal(on(), 2); assert.equal(a.has.size, 1, 'a server that lost it gets it again');
  for (const n of [1, 2, 3, 4]) { db.exec(`INSERT INTO m VALUES ('${n}')`); await run(); }
  assert.equal(a.has.size, 3); assert.equal(fs.readdirSync('backup').length, 1);
  db.exec("INSERT INTO m VALUES ('late')"); await run({ COPY_SERVERS: 'http://127.0.0.1:9' }); assert.equal(on(), 0, 'the copy here is still made'); db.close();

  const next = path.join(root, 'next'); fs.mkdirSync(next); process.chdir(next);
  await assert.rejects(run({ COPY_RELAYS: 'ws://127.0.0.1:9' }), /did not answer/); assert.ok(!fs.existsSync('cordn.sqlite'));
  for (const [k, v] of b.has) b.has.set(k, Buffer.from(v).fill(0, 20, 30));
  await run(); const d = new DatabaseSync('cordn.sqlite'); assert.equal(d.prepare('SELECT count(*) n FROM m').get().n, 5); d.close();
  const empty = path.join(root, 'empty'); fs.mkdirSync(empty); process.chdir(empty);
  await run({ CORDN_SERVER_PRIVATE_KEY: bytesToHex(generateSecretKey()) }); assert.ok(!fs.existsSync('cordn.sqlite'), 'a key with no copies starts empty');
});
