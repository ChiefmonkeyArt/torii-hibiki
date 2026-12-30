// The small footprint (ADR-0013): one copy of each event, pages built once,
// pictures sent from disk, a picture process that stops, and quiet syncs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { EventStore } from 'applesauce-core';
import { HibikiEventDatabase } from '../src/eventdb.mjs';
import { createApp } from '../src/server.mjs';
import { loadConfig } from '../src/config.mjs';
import { makeFeed } from '../src/feed.mjs';
import { makeIngest } from '../src/ingest.mjs';
import { makeLinks } from '../src/links.mjs';
import { bigProgressive, sharpBackend } from '../src/imaging.mjs';
import { makeCache } from '../src/imgcache.mjs';
import { makeProxies } from '../src/proxy.mjs';
import { makeSigner } from '../src/signer.mjs';

const sk = generateSecretKey(), owner = getPublicKey(sk), now = () => Math.floor(Date.now() / 1000);
const ev = (kind, content = '', tags = [], ago = 60) => finalizeEvent({ kind, content, tags, created_at: now() - ago }, sk);
const fresh = () => { const db = new HibikiEventDatabase(':memory:'); return { db, store: new EventStore({ database: db }) }; };
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); return f(); };

test('old posts are removed in batches, all of them', () => {
  const { db } = fresh();
  for (let i = 0; i < 1100; i++) db.add({ id: String(i).padStart(64, '0'), kind: 1, pubkey: owner, created_at: i < 1050 ? 100 : now(), content: '', tags: [['t', 'x']], sig: '' });
  db.removeByFilters({ kinds: [1], until: 200 });
  assert.equal(db.getByFilters({ kinds: [1] }).length, 50);
  assert.equal(db.getByFilters({ kinds: [1], '#t': ['x'] }).length, 50, 'and their tags');
});

test('link previews are only looked for in posts that arrived since the last look', () => {
  const { store } = fresh(), asked = [];
  const ingest = { graph: { follows: new Set(), hop2: new Map(), mutes: new Set() }, want() {} };
  let room = true;
  const feed = makeFeed({ cfg: { owner, basePath: '/hibiki' }, store, ingest, signer: { sign: (u) => u }, links: { get: () => null, want: (u) => { asked.push(...u); return room; } } });
  store.add(ev(1, 'https://one.example/a'));
  room = false; feed.warmLinks();
  assert.deepEqual(asked, ['https://one.example/a']);
  room = true; feed.warmLinks();
  assert.equal(asked.length, 2, 'a full queue is tried again');
  store.add(ev(1, 'https://two.example/b')); feed.warmLinks(); feed.warmLinks();
  assert.deepEqual(asked.slice(2), ['https://two.example/b']);
});

test('the preview queue says when it is full, and counts what it learned', async () => {
  const links = makeLinks({ fetchMeta: async () => ({ title: 'A title' }), log() {} });
  assert.equal(links.want(['https://a.example/1']), true);
  await links.idle();
  assert.equal(links.rev(), 1);
  assert.equal(links.want(Array.from({ length: 700 }, (_, i) => `https://b.example/${i}`)), false);
});

test('a page is built once, and again after a sync', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-'));
  const { db, store } = fresh();
  const state = { rev: 0, lastSync: now() };
  const ingest = { graph: { follows: new Set(), hop2: new Map(), mutes: new Set(), outbox: new Map() }, state, stop() {}, want() {} };
  const app = createApp({ ...loadConfig({ HIBIKI_OWNER: owner, HIBIKI_SECRET: 'cd'.repeat(32), HIBIKI_DATA: dir, HIBIKI_DEV: '1' }) }, { db, store, ingest, log() {} });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const get = async () => (await fetch(`http://127.0.0.1:${app.server.address().port}/hibiki/api/feed?section=circle`)).text();
  const first = await get();
  store.add(ev(1, 'A new post about the harbour'));
  assert.equal(await get(), first, 'the same page while nothing was synced');
  state.rev++;
  assert.match(await get(), /harbour/);
});

test('away for half an hour: fewer syncs, and one at once on return', () => {
  const { store } = fresh();
  const ing = makeIngest({ cfg: { owner, indexRelays: [], profileRelays: [], maxOutboxRelays: 1, retainDays: 14 }, store });
  let ran = 0;
  Object.defineProperty(ing.state, 'running', { get() { ran++; return true; } }); // counts attempts, does nothing
  ing.state.lastSync = now() - 300;
  ing.due(); assert.equal(ran, 1, 'someone is looking: every time');
  ing.state.seen = Date.now() - 31 * 60000;
  ing.due(); assert.equal(ran, 1, 'nobody is: not yet');
  ing.state.lastSync = now() - 1900;
  ing.due(); assert.equal(ran, 2, 'half an hour after the last');
  ing.present(); assert.equal(ran, 3, 'back: at once');
  ing.present(); assert.equal(ran, 3);
});

const sharp = await import('sharp').then((m) => m.default, () => null);
test('pictures are converted in a process that has no secret and stops when idle', { skip: !sharp && 'sharp does not run here' }, async () => {
  process.env.HIBIKI_SECRET = 'x'.repeat(64);
  const im = await sharpBackend({ idle: 200 });
  const src = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#c33' } }).withExif({ IFD0: { Copyright: 'GPS-SECRET' } }).jpeg().toBuffer();
  const [a, b] = await Promise.all([im.render(src, 320), im.render(Buffer.from('not a picture'), 320).catch((e) => e)]);
  assert.equal(a.type, 'image/webp'); assert.equal((await sharp(a.body).metadata()).width, 320);
  assert.ok(!a.body.includes('GPS-SECRET')); assert.equal(b.status, 415, 'a bad picture fails alone');
  if (process.platform === 'linux') for (const p of fs.readFileSync(`/proc/self/task/${process.pid}/children`, 'utf8').trim().split(' ')) {
    assert.ok(!fs.readFileSync(`/proc/${p}/environ`, 'utf8').includes('HIBIKI_SECRET'));
  }
  assert.ok(await until(() => !im.running()), 'stopped');
  assert.equal((await im.render(src, 160)).type, 'image/webp', 'and starts again');
  im.stop(); delete process.env.HIBIKI_SECRET;
});

test('a very large progressive JPEG is recognised from its header', () => {
  const head = (sof, h, w) => { const b = Buffer.alloc(30); b.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, sof, 0, 17, 8]); b.writeUInt16BE(h, 13); b.writeUInt16BE(w, 15); return b; };
  assert.equal(bigProgressive(head(0xc2, 4500, 6000)), true);
  assert.equal(bigProgressive(head(0xc0, 4500, 6000)), false, 'an ordinary one is read row by row');
  assert.equal(bigProgressive(head(0xc2, 1000, 2000)), false);
  assert.equal(bigProgressive(Buffer.from('nothing')), false);
});

test('a cached picture is sent straight from disk, whole and with its type', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-')), cache = makeCache(dir, 1e8), signer = makeSigner(Buffer.alloc(32, 1));
  const url = signer.img('https://pics.example/a.jpg', 640), [sig, w, u] = url.split('/').slice(-3);
  const body = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(100000, 7)]);
  await cache.put(`img|sharp|${w}|${u}`, body);
  const { img } = makeProxies({ signer, cache, imager: { name: 'sharp', render() { throw new Error('converted again'); } } });
  const srv = http.createServer((req, res) => img(req, res, sig, w, u));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const r = await fetch(`http://127.0.0.1:${srv.address().port}/`);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(Buffer.compare(Buffer.from(await r.arrayBuffer()), body), 0);
  assert.equal(await cache.open('nothing'), null);
});
