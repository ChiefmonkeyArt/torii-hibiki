// Remote signers (NIP-46, ADR-0008): the node's sealed mailbox, then the real
// browser code (web/signer.js, web/nwc.js) against a stand-in signer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { v2 } from 'nostr-tools/nip44';
import { EventStore } from 'applesauce-core';
import { HibikiEventDatabase } from '../src/eventdb.mjs';
import { createApp } from '../src/server.mjs';
import { loadConfig } from '../src/config.mjs';
import { makeSignerHop, checkSignerEvent, visitor } from '../src/signerhop.mjs';
import { encodeQR } from '../../web/qr.mjs';

const now = () => Math.floor(Date.now() / 1000), R = ['wss://a.example.com', 'wss://b.example.com'];
const hexOf = (b) => Buffer.from(b).toString('hex'), tok = () => hexOf(generateSecretKey());
const seal = (sk, to, o) => finalizeEvent({ kind: 24133, created_at: now(), tags: [['p', to]], content: v2.encrypt(typeof o === 'string' ? o : JSON.stringify(o), v2.utils.getConversationKey(sk, to)) }, sk);
const unseal = (sk, ev) => JSON.parse(v2.decrypt(ev.content, v2.utils.getConversationKey(sk, ev.pubkey)));

/** A stand-in for the relays: hands every message to whoever listens for that key. */
function fakeRelays() {
  const subs = new Set(), seen = [];
  const net = {
    seen, down: false, conns: 0,
    connect(relays, pk, on) { const s = { pk, on }; subs.add(s); net.conns++; net.asked = relays; return { ready: net.down ? Promise.reject(new Error('down')) : Promise.resolve(), async send(ev) { seen.push(ev); net.put(ev); }, close() { subs.delete(s); net.conns--; } }; },
    put(ev) { for (const s of subs) if (ev.tags[0][1] === s.pk) setTimeout(() => { s.on(ev); s.on(ev); }, 2); },
  };
  return net;
}
/** Any NIP-46 signer: holds the owner's key, answers over the relays. */
function standIn(net, userSk) {
  const sk = generateSecretKey(), pk = getPublicKey(sk), log = [];
  const s = { sk, pk, log, silent: false, tamper: false, auth: false, answer(to, o) { net.put(seal(sk, to, o)); } };
  net.connect([], pk, (() => { const did = new Set(); return (ev) => {
    if (did.has(ev.id)) return; did.add(ev.id);
    const m = unseal(sk, ev), re = (result, error) => s.answer(ev.pubkey, { id: m.id, result, error }); log.push(m);
    if (s.silent) return;
    if (m.method === 'connect') return m.params[1] === s.secret ? re('ack') : re('', 'invalid secret');
    if (m.method === 'get_public_key') return re(getPublicKey(userSk));
    if (m.method === 'switch_relays') return re('null');
    if (m.method === 'logout') return re('ack');
    if (m.method === 'nip44_encrypt') return re(v2.encrypt(m.params[1], v2.utils.getConversationKey(userSk, m.params[0])));
    if (m.method === 'nip44_decrypt') return re(v2.decrypt(m.params[1], v2.utils.getConversationKey(userSk, m.params[0])));
    if (m.method === 'sign_event') {
      if (s.auth) re('auth_url', 'https://signer.example/ok');
      const t = JSON.parse(m.params[0]); if (s.tamper) t.content = 'something else';
      return re(JSON.stringify(finalizeEvent(t, userSk)));
    }
    re('', 'unsupported');
  }; })());
  return s;
}

test('signer envelope: only a sealed message signed by this connection key', () => {
  const sk = generateSecretKey(), pk = getPublicKey(sk), to = getPublicKey(generateSecretKey());
  const ev = seal(sk, to, 'x');
  assert.equal(checkSignerEvent(ev, pk), '');
  assert.equal(checkSignerEvent(ev, to), 'wrong connection key');
  assert.match(checkSignerEvent({ ...ev, kind: 1 }, pk), /not a signer message/);
  assert.match(checkSignerEvent({ ...ev, tags: [['p', to], ['e', to]] }, pk), /bad signer key/);
  assert.match(checkSignerEvent({ ...ev, content: 'y' }, pk), /bad signature/);
  assert.match(checkSignerEvent({ ...ev, created_at: now() - 900 }, pk), /clock/);
  assert.match(checkSignerEvent(finalizeEvent({ kind: 24133, created_at: now(), tags: [['p', to]], content: 'x'.repeat(70000) }, sk), pk), /bad content/);
  assert.equal(visitor('2001:db8:1:2:aaaa::1'), visitor('2001:db8:1:2:bbbb::9')); assert.notEqual(visitor('198.51.100.1'), visitor('198.51.100.2'));
});

test('mailbox: keeps an answer while the page sleeps, delivers once, ignores junk', async () => {
  const net = fakeRelays(), hop = makeSignerHop({ connect: net.connect }), sk = generateSecretKey(), pk = getPublicKey(sk), other = generateSecretKey(), k = tok();
  await hop.open({ tok: k, pk, relays: R });
  await hop.open({ tok: k, pk, relays: R }); // the same page asking again joins the same mailbox
  assert.equal(hop.size, 1);
  const good = seal(other, pk, 'hello');
  net.put(good); net.put({ ...good, id: 'f'.repeat(64) }); net.put({ ...good, kind: 1 });
  await new Promise((r) => setTimeout(r, 15));
  const a = await hop.poll(k, 0);
  assert.deepEqual(a.events.map((e) => e.id), [good.id], 'one copy although every relay delivered it');
  assert.deepEqual((await hop.poll(k, a.next, false, 10)).events, [], 'not delivered twice');
  const waiting = hop.poll(k, a.next); net.put(seal(other, pk, 'later'));
  assert.equal((await waiting).events.length, 1, 'a waiting page hears at once');
  await assert.rejects(hop.poll(tok(), 0), (e) => e.status === 404, 'the token is the only way in');
  await assert.rejects(hop.open({ tok: k, pk: getPublicKey(other), relays: R }), (e) => e.status === 400);
  hop.close(); assert.equal(net.conns, 0, 'closing drops the relay connections');
});

test('mailbox limits: public relays only, per visitor, in all, time and sends', async () => {
  const net = fakeRelays(), hop = makeSignerHop({ connect: net.connect, ttl: 60 }), pk = getPublicKey(generateSecretKey());
  for (const relays of [['ws://a.example.com'], ['wss://127.0.0.1'], ['wss://db.internal'], [], ['wss://a.co', 'wss://b.co', 'wss://c.co', 'wss://d.co', 'wss://e.co']])
    await assert.rejects(hop.open({ tok: tok(), pk, relays }), (e) => e.status === 400);
  for (let i = 0; i < 6; i++) await hop.open({ tok: tok(), pk, relays: R }, { ip: '198.51.100.1' });
  assert.equal(hop.size, 4, 'a visitor replaces their own oldest');
  for (let i = 0; i < 8; i++) await hop.open({ tok: tok(), pk, relays: R }, { ip: `198.51.100.${10 + i}` });
  await assert.rejects(hop.open({ tok: tok(), pk, relays: R }, { ip: '203.0.113.5' }), (e) => e.status === 429);
  await hop.open({ tok: tok(), pk, relays: R }, { owner: true }); // the owner is never crowded out
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(hop.size, 0); assert.equal(net.conns, 0);
  const sk = generateSecretKey(), k = tok(), h2 = makeSignerHop({ connect: net.connect });
  await h2.open({ tok: k, pk: getPublicKey(sk), relays: R });
  for (let i = 0; i < 20; i++) await h2.send(k, seal(sk, pk, 'n' + i));
  await assert.rejects(h2.send(k, seal(sk, pk, 'more')), (e) => e.status === 429);
  h2.close(); net.down = true;
  await assert.rejects(h2.open({ tok: tok(), pk, relays: R }), (e) => e.status === 502 && /no signer relay/.test(e.message));
  assert.equal(h2.size, 0);
});

/** The browser half, running the shipped files against a real Hibiki server. */
async function setup(t, { userSk = generateSecretKey(), signerSk = userSk } = {}) {
  const net = fakeRelays(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-s-')), owner = getPublicKey(userSk);
  const cfg = loadConfig({ HIBIKI_OWNER: owner, HIBIKI_SECRET: 'cd'.repeat(32), HIBIKI_DATA: dir, HIBIKI_ORIGIN: 'https://node.example' });
  const db = new HibikiEventDatabase(':memory:');
  const ingest = { graph: { follows: new Set(), hop2: new Map(), mutes: new Set(), outbox: new Map(), ownerRelays: [] }, state: {}, stop() {}, nwcTransport: {} };
  const app = createApp(cfg, { db, store: new EventStore({ database: db }), ingest, log: () => {}, signerConnect: net.connect });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); app.server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.server.address().port}/hibiki/api/`, kept = new Map(), sess = new Map(), auths = [], bodies = [], cut = { n: 0 };
  const page = () => {
    const w = {}, ctx = vm.createContext({ self: w, window: w, crypto, TextEncoder, TextDecoder, URLSearchParams, setTimeout, clearTimeout, location: { origin: 'https://node.example' }, matchMedia: () => ({ matches: true }), sessionStorage: { getItem: (k) => sess.get(k) ?? null, setItem: (k, v) => sess.set(k, v), removeItem: (k) => sess.delete(k) } });
    for (const f of ['nwc.js', 'signer.js']) vm.runInContext(fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8'), ctx);
    return w.HibikiSigner({
      store: { get: (k, d) => (kept.has(k) ? JSON.parse(kept.get(k)) : d), set: (k, v) => kept.set(k, JSON.stringify(v)) },
      lib: async () => w.HibikiNWC, owner: () => owner, relays: () => cfg.signerRelays, auth: (u) => auths.push(u),
      call: async (p, o) => { bodies.push(o.body); if (cut.n > 0) { cut.n--; throw new TypeError('Load failed'); } const r = await fetch(base + p, { method: o.method, body: o.body, headers: { 'x-hibiki': '1', 'content-type': 'application/json' } }), j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j; },
    });
  };
  return { cut, net, base, owner, page, signer: standIn(net, signerSk), auths, bodies, kept, sess, app };
}
const draft = (kind, content = '', tags = []) => ({ kind, content, tags, created_at: now() });

test('link sign-in with any signer: standard link, checked secret, login, sign, seal, sign out', { timeout: 10000 }, async (t) => {
  const { net, base, owner, page, signer, bodies, kept, sess, auths } = await setup(t), s = page();
  const p = await s._link(), u = new URL(p.uri);
  assert.equal(u.protocol, 'nostrconnect:'); assert.equal(p.uri.slice(15, 79), p.pk);
  assert.deepEqual(u.searchParams.getAll('relay'), ['wss://relay.ditto.pub', 'wss://offchain.pub', 'wss://relay.nostr.net'], 'independent relays only');
  assert.match(u.searchParams.get('perms'), /sign_event:27235,sign_event:1,/); assert.ok(u.searchParams.get('secret').length >= 32);
  assert.ok(encodeQR(p.uri).rows.length <= 101, 'the QR code stays scannable');
  assert.equal(net.conns, 1, 'making a link opens nothing on the node');
  const paired = s._begin(p); await new Promise((r) => setTimeout(r, 40));
  const imposter = generateSecretKey();
  net.put(seal(imposter, p.pk, { id: 'x', result: 'ack' })); net.put(seal(imposter, p.pk, { id: 'x', result: 'wrong' }));
  await new Promise((r) => setTimeout(r, 30)); assert.ok(!s.paired(), 'no secret, no pairing');
  signer.answer(p.pk, { id: 'y', result: p.secret });
  await paired; assert.ok(s.paired()); assert.equal(sess.size, 0, 'the pairing note is cleared');
  const ev = await s.api.signEvent(draft(27235, '', [['u', 'https://node.example/hibiki/api/login'], ['method', 'POST']]));
  const r = await fetch(base + 'login', { method: 'POST', headers: { 'x-hibiki': '1', authorization: 'Nostr ' + Buffer.from(JSON.stringify(ev)).toString('base64') } });
  assert.equal(r.status, 200, 'the same owner check as before');
  assert.equal((await s.api.signEvent(draft(7, '+'))).pubkey, owner);
  assert.equal(await s.api.nip44.decrypt(owner, await s.api.nip44.encrypt(owner, 'wallet')), 'wallet');
  signer.auth = true; await s.api.signEvent(draft(7, '+')); assert.deepEqual([...new Set(auths)], ['https://signer.example/ok']); signer.auth = false;
  const again = page(); assert.ok(again.paired(), 'one pairing per device'); assert.equal((await again.api.signEvent(draft(1, 'hi'))).content, 'hi');
  signer.tamper = true; await assert.rejects(again.api.signEvent(draft(1, 'hi')), /changed the event/);
  const sent = bodies.join('') + JSON.stringify(net.seen);
  for (const x of [p.sk, p.secret, '"sign_event"']) assert.ok(!sent.includes(x), 'the node and relays never see keys, the secret or the request');
  await again.end(); assert.equal(signer.log.at(-1).method, 'logout'); assert.equal(kept.get('signer'), 'null'); assert.ok(!again.paired());
});

test('a phone that dropped the page picks the pairing up again', { timeout: 10000 }, async (t) => {
  const { page, signer, sess } = await setup(t), first = page(), p = await first._link();
  first._begin(p).catch(() => {}); await new Promise((r) => setTimeout(r, 40));
  const saved = JSON.parse(sess.get('hibiki.pairing')); assert.equal(saved.secret, p.secret);
  first.cancel(); // the page is gone; the signer answers while nobody is looking
  signer.answer(p.pk, { id: 'y', result: p.secret }); await new Promise((r) => setTimeout(r, 20));
  const second = page(); await second._link(); await second._begin(saved);
  assert.ok(second.paired());
});

test('a first request cut off by the switch to the signer app is sent again', { timeout: 10000 }, async (t) => {
  const { page, signer, cut } = await setup(t), s = page(), p = await s._link();
  cut.n = 1;
  const paired = s._begin(p); await new Promise((r) => setTimeout(r, 900));
  signer.answer(p.pk, { id: 'y', result: p.secret });
  await paired; assert.ok(s.paired());
});

test('bunker links, wrong secret, wrong key, relays down', { timeout: 10000 }, async (t) => {
  const { net, page, signer, kept } = await setup(t), s = page();
  signer.secret = 'abc';
  const link = (x) => `bunker://${signer.pk}?relay=${encodeURIComponent('wss://their.relay.example/')}&secret=${x}`;
  await assert.rejects(s._bunker('nope'), /not a bunker link/);
  await assert.rejects(s._bunker(link('bad')), /invalid secret/); assert.ok(!s.paired());
  await s._bunker(link('abc')); assert.ok(s.paired());
  assert.deepEqual(net.asked, ['wss://their.relay.example'], 'uses the relays the signer named');
  const w = await setup(t, { signerSk: generateSecretKey() }), s2 = w.page(); w.signer.secret = 'abc';
  await assert.rejects(s2._bunker(`bunker://${w.signer.pk}?relay=wss://their.relay.example&secret=abc`), /different key/);
  assert.ok(!s2.paired() && !w.kept.get('signer'));
  net.down = true; const s3 = page();
  await assert.rejects(s3._begin(await s3._link()), /no signer relay answered/); assert.ok(kept.get('signer'));
});
