// ADR-0029: finding the big story, its pictures, and the live numbers on Today.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventStore } from 'applesauce-core';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { HibikiEventDatabase } from '../src/eventdb.ts';
import { makeFeed } from '../src/feed.ts';
import { makeSigner } from '../src/signer.ts';
import { findStory, fits, makePics } from '../src/story.ts';
import { hasQr } from '../src/qr.ts';

const older = (by = {}, people = 200) => () => ({ by: new Map(Object.entries(by)), people });
const said = (texts) => texts.map((text, i) => ({ id: 'p' + i, pubkey: 'k' + i, text }));
const fill = Array.from({ length: 20 }, (_, i) => 'my garden is doing fine number' + i);

test('the story is a name many people use at once; greetings, common words and old favourites are not', () => {
  const up = ['Acme is down', 'Shut down your Acme now', 'acme lost my sats', 'So sorry for #acme users', 'Acme again', 'What happened to @getAcme and Acme?'];
  const s = findStory(said([...up, ...fill]), older());
  assert.equal(s.word, 'acme'); assert.equal(s.people, 6); assert.equal(s.ids.length, 6);
  assert.equal(findStory(said([...up, ...fill]), older({ acme: 60 })), null, 'people always talk about it');
  assert.equal(findStory(said([...Array(9).fill('Happy New Year everyone'), ...fill]), older()), null, 'a greeting');
  assert.equal(findStory(said([...Array(9).fill('i baked bread'), ...fill]), older()), null, 'not a name');
  assert.equal(findStory(said([...up.slice(0, 4), ...fill]), older()), null, 'four people are not enough');
});

test('reposted and quoting posts join a story but do not make one', () => {
  const up = Array(6).fill('Acme is down'), via = { id: 'v', pubkey: 'x', text: 'Confirmed, Acme was swept', via: true }, q = { id: 'q', pubkey: 'y', text: 'Terrible', quotes: ['p0'] };
  const s = findStory([...said([...up, ...fill]), via, q], older());
  assert.ok(s.ids.includes('v') && s.ids.includes('q')); assert.equal(s.people, 8);
  assert.equal(findStory(said([...up, ...fill]).map((x) => ({ ...x, via: true })), older()), null);
});

/** A white picture with a QR-like code: three corner squares, `u` pixels a module, 29 modules wide. */
function code(w, h, u, x0, y0, corners = 3) {
  const g = new Uint8Array(w * h).fill(255);
  for (const [cx, cy] of [[0, 0], [22, 0], [0, 22]].slice(0, corners)) for (let y = 0; y < 7 * u; y++) for (let x = 0; x < 7 * u; x++) {
    const m = Math.min(Math.floor(x / u), Math.floor(y / u), 6 - Math.floor(x / u), 6 - Math.floor(y / u));
    if (m !== 1) g[(y0 + cy * u + y) * w + x0 + cx * u + x] = 0;
  }
  return g;
}
test('a payment code is seen; a small one in a large picture and plain squares are not', () => {
  assert.equal(hasQr(code(300, 400, 8, 30, 60), 300, 400), true);
  assert.equal(hasQr(code(800, 800, 4, 600, 600), 800, 800), false, 'a small code in artwork is fine');
  assert.equal(hasQr(code(300, 400, 8, 30, 60, 2), 300, 400), false);
  assert.equal(hasQr(new Uint8Array(300 * 400), 300, 400), false);
  assert.ok(fits({ w: 800, h: 600, qr: false })); assert.ok(!fits({ w: 800, h: 600, qr: true })); assert.ok(!fits({ w: 90, h: 90, qr: false })); assert.ok(!fits({ w: 1200, h: 120, qr: false }));
});

test('pictures are checked one by one in the background, once each', async () => {
  let n = 0; const pics = makePics({ look: async (u) => { n++; if (u === 'bad') throw new Error('gone'); return { w: 640, h: 480, qr: u === 'qr' }; } });
  assert.equal(pics.get('a'), undefined); pics.get('qr'); pics.get('bad'); assert.ok(pics.checking());
  await pics.settle(2000); assert.ok(!pics.checking());
  assert.deepEqual(['a', 'qr', 'bad', 'a'].map(pics.get), [true, false, false, true]); assert.equal(n, 3);
});

test('Today: the story leads with its subject, takes pictures from its posts, and pulse counts what is new', () => {
  const owner = getPublicKey(generateSecretKey()), keys = Array.from({ length: 30 }, generateSecretKey), pks = keys.map(getPublicKey);
  const store = new EventStore({ database: new HibikiEventDatabase(':memory:') }), t = Math.floor(Date.now() / 1000) - 7200;
  const post = (k, content, at = t, tags = [], kind = 1) => { const e = finalizeEvent({ kind, created_at: at, tags, content }, k); store.add(e); return e; };
  post(keys[0], JSON.stringify({ name: 'Acme' }), t, [], 0);
  const lead = post(keys[0], 'We are looking into a problem with our servers at Acme.'), late = post(keys[0], 'Update: Acme is back for most people now.', t + 3000);
  const a = post(keys[1], 'Acme lost my sats this morning https://pics.example/a.png', t + 10);
  post(keys[2], 'Pay me back Acme, here is my code https://pics.example/qr.png', t + 20);
  post(keys[3], 'Acme picture that is sensitive https://pics.example/cw.png', t + 30, [['content-warning', 'x']]);
  for (let i = 4; i < 9; i++) post(keys[i], `Shut down your Acme now, says person ${i}`, t + 40 + i);
  for (let i = 9; i < 30; i++) post(keys[i], `my garden is doing fine, number ${i}`, t + 60 + i);
  for (let i = 4; i < 8; i++) post(keys[i], '+', t + 100, [['e', lead.id], ['p', pks[0]]], 7);
  const re = post(keys[5], 'Mine too, look https://pics.example/reply.png', t + 200, [['e', a.id, '', 'root'], ['p', pks[1]]]);
  const ingest = { state: { lastSync: 5 }, graph: { follows: new Set(pks), hop2: new Map(), mutes: new Set(), updated: 1 } };
  const feed = makeFeed({ cfg: { owner }, store, ingest, signer: makeSigner('ab'.repeat(32)), pics: { get: (u) => !u.includes('qr'), rev: () => 0 } });
  const d = feed.section('today'), s = d.story;
  assert.equal(s.word, 'acme'); assert.equal(s.lead, lead.id); assert.equal(s.latest, late.id); assert.equal(s.people, 9); assert.equal(s.count, 10);
  assert.deepEqual(s.thumbs.map((x) => x.id), [a.id, re.id], 'the post, then the reply; no QR code and nothing behind a warning');
  assert.ok(s.thumbs.every((x) => x.src.includes('/img/'))); assert.ok(!s.voices.includes(lead.id));
  assert.ok(![...d.rising, ...d.missed].some((x) => s.posts.some((y) => y.id === x.id)), 'a post is shown once');
  assert.deepEqual(d.n[lead.id], [0, 4, 0, 0]);
  post(keys[8], '+', t + 300, [['e', lead.id], ['p', pks[0]]], 7); post(keys[20], 'A brand new post about the garden', t + 7000);
  const p = feed.pulse([lead.id], d.newest);
  assert.deepEqual(p.n[lead.id], [0, 5, 0, 0]); assert.equal(p.fresh, 1); assert.equal(p.now[0].id, re.id); assert.equal(p.now[0].how, 'reply');
});

test('a quiet day: the most talked about post and the replies to it', () => {
  const k = generateSecretKey(), k2 = generateSecretKey(), store = new EventStore({ database: new HibikiEventDatabase(':memory:') }), t = Math.floor(Date.now() / 1000) - 3600;
  const e = finalizeEvent({ kind: 1, created_at: t, tags: [], content: 'A lovely walk by the sea today' }, k); store.add(e);
  store.add(finalizeEvent({ kind: 1, created_at: t + 60, tags: [['e', e.id, '', 'root'], ['p', e.pubkey]], content: 'That looks wonderful' }, k2));
  const feed = makeFeed({ cfg: { owner: '0'.repeat(64) }, store, ingest: { state: {}, graph: { follows: new Set([k, k2].map(getPublicKey)), hop2: new Map(), mutes: new Set() } }, signer: makeSigner('ab'.repeat(32)) });
  const s = feed.section('today').story;
  assert.equal(s.word, null); assert.equal(s.lead, e.id); assert.equal(s.said[0].content, 'That looks wonderful');
});
