// Public groups (NIP-29, ADR-0021) against a small stand-in group server.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { nip19 } from 'nostr-tools';
import { EventStore } from 'applesauce-core';
import { HibikiEventDatabase } from '../src/eventdb.ts';
import { createApp } from '../src/server.ts';
import { loadConfig } from '../src/config.ts';
import { parseInvite, plainRelay, refusal } from '../src/groups.ts';

const ownerSk = generateSecretKey(), owner = getPublicKey(ownerSk), friendSk = generateSecretKey(), friend = getPublicKey(friendSk), srvSk = generateSecretKey();
const now = () => Math.floor(Date.now() / 1000);
const ev = (sk, kind, tags, content = '', at = now()) => finalizeEvent({ kind, created_at: at, tags, content }, sk);

/** A group server that wants a sign-in before it takes a post. Only what these tests use. */
async function groupServer(evs) {
  const got = [], socks = new Set(), srv = http.createServer();
  const match = (e, f) => (!f.kinds || f.kinds.includes(e.kind)) && (!f.since || e.created_at >= f.since) && (!f.until || e.created_at <= f.until) && Object.entries(f).every(([k, v]) => k[0] !== '#' || e.tags.some((t) => t[0] === k[1] && v.includes(t[1])));
  srv.on('upgrade', (req, s) => {
    socks.add(s); let buf = Buffer.alloc(0), who = '';
    s.on('error', () => {});
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const say = (m) => { const b = Buffer.from(JSON.stringify(m)), h = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]); s.write(Buffer.concat([h, b])); };
    say(['AUTH', 'say-this']);
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 6) return;
        let n = buf[1] & 127, o = 2; if (n === 126) { n = buf.readUInt16BE(2); o = 4; }
        if (buf.length < o + 4 + n) return;
        const key = buf.subarray(o, o + 4), b = Buffer.from(buf.subarray(o + 4, o + 4 + n)), op = buf[0] & 15; buf = buf.subarray(o + 4 + n);
        if (op === 8) { s.end(); return; }
        if (op !== 1) continue;
        for (let i = 0; i < b.length; i++) b[i] ^= key[i & 3];
        const [t, a, ...f] = JSON.parse(b.toString());
        if (t === 'REQ' && !who && f.some((x) => x['#h']?.includes('club'))) say(['CLOSED', a, 'auth-required: members only']);
        else if (t === 'REQ') { const sent = new Set(); for (const e of evs) if (f.some((x) => match(e, x)) && !sent.has(e.id)) { sent.add(e.id); say(['EVENT', a, e]); } say(['EOSE', a]); }
        else if (t === 'AUTH') { who = a.pubkey; say(['OK', a.id, true, '']); }
        else if (t === 'EVENT') {
          if (!who) say(['OK', a.id, false, 'auth-required: who are you']);
          else if (a.content === 'no') say(['OK', a.id, false, 'blocked: you are not a member']);
          else { got.push(a); evs.push(a); say(['OK', a.id, true, '']); }
        }
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `ws://127.0.0.1:${srv.address().port}`, got, close() { for (const s of socks) s.destroy(); srv.close(); } };
}

test('group names, invites and refusals', () => {
  assert.equal(plainRelay('Groups.Example.com/'), 'wss://groups.example.com');
  assert.deepEqual(parseInvite("groups.example.com'abc"), { r: 'wss://groups.example.com', id: 'abc', code: '' });
  const n = nip19.naddrEncode({ kind: 39000, pubkey: friend, identifier: 'abc', relays: ['wss://groups.example.com'] });
  assert.equal(parseInvite('nostr:' + n).id, 'abc');
  assert.equal(parseInvite('hello'), null);
  assert.ok(refusal('blocked: you are not a member'));
});

test('public groups: find, read, media, sign in, post, join and leave', async (t) => {
  const g = (id, name, people, more = []) => [ev(srvSk, 39000, [['d', id], ['name', name], ['about', 'About ' + name], ...more]), ev(srvSk, 39001, [['d', id], ['p', friend, 'admin']]), ev(srvSk, 39002, [['d', id], ...people.map((p) => ['p', p])])];
  const first = ev(friendSk, 9, [['h', 'tide']], 'Low tide https://img.example/tide.jpg', now() - 60);
  const evs = [...g('tide', 'Tide watchers', [friend, getPublicKey(srvSk), getPublicKey(generateSecretKey())]), ...g('mine', 'My group', [owner, friend]), ...g('shh', 'Hidden one', [friend], [['hidden']]), ...g('club', 'The club', [friend], [['private']]), ...g('t', 'test', [getPublicKey(srvSk)]),
    first, ev(ownerSk, 9, [['h', 'tide'], ['q', first.id]], 'Lovely', now() - 30), ev(friendSk, 7, [['h', 'tide'], ['e', first.id]], '+', now() - 20), { ...ev(friendSk, 9, [['h', 'tide']], 'real'), content: 'forged' }];
  evs.push(ev(friendSk, 9, [['h', 'club']], 'Members only'));
  const srv = await groupServer(evs), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-g-'));
  const cfg = loadConfig({ HIBIKI_OWNER: owner, HIBIKI_SECRET: 'cd'.repeat(32), HIBIKI_DATA: dir, HIBIKI_ORIGIN: 'https://node.example' });
  const db = new HibikiEventDatabase(':memory:'), store = new EventStore({ database: db });
  const ingest = { graph: { follows: new Set([friend]), hop2: new Map(), mutes: new Set(), outbox: new Map(), ownerRelays: [], updated: Date.now() }, state: { lastSync: now(), relaysUsed: 1, lastError: null }, tick() {}, stop() {}, async fetchThread() {}, async fetchProfile() {}, async query() { return []; }, nwcTransport: {} };
  const app = createApp(cfg, { db, store, ingest, log: () => {}, groups: { ok: (u) => u.startsWith('ws'), servers: [srv.url] } });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.server.address().port}/hibiki/api`;
  assert.equal((await fetch(base + '/groups?k=home')).status, 401, 'groups need the owner session');
  const l = await fetch(base + '/login', { method: 'POST', headers: { 'x-hibiki': '1', authorization: 'Nostr ' + Buffer.from(JSON.stringify(ev(ownerSk, 27235, [['u', 'https://node.example/hibiki/api/login'], ['method', 'POST']]))).toString('base64') } });
  const cookie = l.headers.get('set-cookie').split(';')[0];
  const get = async (q) => (await fetch(base + '/groups?' + new URLSearchParams(q), { headers: { cookie } })).json();
  const post = async (b) => { const r = await fetch(base + '/groups', { method: 'POST', headers: { cookie, 'x-hibiki': '1', 'content-type': 'application/json' }, body: JSON.stringify({ r: srv.url, ...b }) }); return { status: r.status, ...await r.json() }; };

  let home; for (let i = 0; i < 40; i++) { home = await get({ k: 'home' }); if (!home.busy && home.groups.length) break; await new Promise((r) => setTimeout(r, 100)); }
  const by = (id) => home.groups.find((x) => x.id === id), tide = by('tide');
  assert.equal(tide.n, 3); assert.equal(tide.fn, 1); assert.ok(tide.w >= 2); assert.equal(tide.mine, false);
  assert.equal(by('mine').mine, true, 'a group that already lists the owner is theirs');
  assert.equal(by('shh'), undefined, 'hidden groups stay hidden'); assert.equal(by('t').thin, true, 'test groups are out of the way');

  const room = await get({ k: 'group', g: tide.k });
  assert.deepEqual(room.items.map((i) => i.content.split(' ')[0]), ['Low', 'Lovely'], 'in order, and the forged one is dropped');
  assert.equal(room.items[1].re, first.id); assert.equal(room.items[0].rx[0][1], 1); assert.deepEqual(room.admins, [friend]);
  const media = await get({ k: 'media', g: tide.k });
  assert.equal(media.items.length, 1); assert.equal(media.items[0].media[0].type, 'image');

  const t0 = Date.now(), club = srv.url.slice(5) + "'club";
  const shut = await get({ k: 'group', g: club });
  assert.equal(shut.need, 'login'); assert.equal(JSON.stringify(shut).includes('Members only'), false);
  const hi = ev(ownerSk, 9, [['h', 'tide']], 'Morning');
  assert.equal((await post({ op: 'send', ev: ev(friendSk, 9, [['h', 'tide']], 'x') })).status, 400, 'only the owner posts');
  assert.equal((await post({ op: 'send', ev: ev(ownerSk, 1, [['h', 'tide']], 'x') })).status, 400, 'only group kinds');
  const a = await post({ op: 'send', ev: hi });
  assert.equal(a.auth.challenge, 'say-this'); assert.equal(srv.got.length, 0); assert.ok(Date.now() - t0 < 3000, 'the owner is asked to sign in at once');
  assert.equal((await post({ op: 'auth', ev: ev(ownerSk, 22242, [['relay', srv.url], ['challenge', 'other']]) })).status, 400, 'an old challenge is refused');
  assert.equal((await post({ op: 'auth', ev: ev(ownerSk, 22242, [['relay', srv.url], ['challenge', 'say-this']]) })).ok, true);
  assert.equal((await post({ op: 'send', ev: hi })).ok, true); assert.equal(srv.got[0].id, hi.id);
  assert.ok((await get({ k: 'group', g: tide.k })).items.some((i) => i.id === hi.id), 'shown at once');
  assert.equal((await post({ op: 'send', ev: ev(ownerSk, 9, [['h', 'tide']], 'no') })).status, 403);

  assert.equal((await post({ op: 'send', ev: ev(ownerSk, 9021, [['h', 'tide']]) })).ok, true);
  home = await get({ k: 'home' }); assert.equal(by('tide').mine, true);
  assert.equal((await post({ op: 'send', ev: ev(ownerSk, 9022, [['h', 'tide']]) })).ok, true);
  home = await get({ k: 'home' }); assert.equal(by('tide').mine, false);
  assert.ok(!fs.readFileSync(path.join(dir, 'groups.json'), 'utf8').includes('Morning'), 'messages are not written to disk');
});
