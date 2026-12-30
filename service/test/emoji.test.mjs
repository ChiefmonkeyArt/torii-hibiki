import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { emojiMap, makeEmoji, parsePack, picture } from '../src/emoji.mjs';
import { makeSigner } from '../src/signer.mjs';

const signer = makeSigner(Buffer.alloc(32, 1), '/hibiki');
const SET = JSON.parse(fs.readFileSync(new URL('../src/emoji.json', import.meta.url), 'utf8'));
const sk = generateSecretKey(), pk = getPublicKey(sk);
const pack = (d, at, emoji, key = sk) => finalizeEvent({ kind: 30030, created_at: at, content: '', tags: [['d', d], ['title', d + ' pack'], ...emoji.map((e) => ['emoji', ...e])] }, key);
const A = (d) => `30030:${pk}:${d}`;

function setup(events, { list = [] } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbk-emoji-')), asked = [];
  const cfg = { owner: 'a'.repeat(64), dataDir, basePath: '/hibiki', primaryRelay: '', indexRelays: ['wss://p.example', 'wss://r.example'] };
  const ingest = { graph: { follows: new Set(), ownerRelays: [] }, query: async () => [], nwcTransport: { async query(relays, [f]) {
    asked.push(f);
    return events.filter((e) => !f.authors || (f.authors.includes(e.pubkey) && f['#d'].includes(e.tags[0][1])));
  } } };
  const store = { getReplaceable: (k) => (k === 10030 ? { tags: list.map((a) => ['a', a]) } : null) };
  return { dataDir, asked, make: () => makeEmoji({ cfg, ingest, store, signer, profile: () => ({ name: '' }) }) };
}

test('custom emoji: only codes in the text, only https, always through this node', () => {
  const ev = { content: 'gm :cat: :evil: and :constructor:', tags: [['emoji', 'cat', 'https://a.example/c.png'], ['emoji', 'dog', 'https://a.example/d.png'], ['emoji', 'evil', 'http://a.example/e.png']] };
  const m = emojiMap(ev, signer);
  assert.deepEqual(Object.keys(m), ['cat']);
  assert.match(m.cat, /^\/hibiki\/img\/[\w-]{22}\/96\//);
  assert.equal(emojiMap({ content: ':cat:', tags: [] }, signer), undefined);
});

test('Hibiki\'s own pictures are served from this node, whichever server a post names', () => {
  const sha = SET.stickers[0][2];
  assert.equal(picture(signer, `https://any.example/${sha}.webp`, 640), `/hibiki/stickers/${sha}.webp`);
  assert.match(picture(signer, `https://any.example/${'0'.repeat(64)}.webp`, 640), /^\/hibiki\/img\//);
  assert.equal(picture(signer, 'http://any.example/x.png', 640), null);
});

test('packs: starter list read once, newest valid version kept, saved, added and removed', async () => {
  const old = pack('one', 100, [['a', 'https://a.example/1.png']]), now = pack('one', 200, [['a', 'https://a.example/2.png'], ['b', 'https://a.example/3.png'], ['bad', 'javascript:1']]);
  const forged = { ...pack('one', 300, [['x', 'https://evil.example/x.png']]), sig: '0'.repeat(128) }; delete forged[Symbol.for('x')];
  const two = pack('two', 100, [['c', 'https://a.example/4.png']]);
  const s = setup([old, now, JSON.parse(JSON.stringify(forged)), two], { list: [A('one')] });
  const e = s.make(), all = await e.all();
  assert.equal(all.stickers.length, SET.stickers.length);
  assert.deepEqual(all.packs.map((p) => [p.a, p.e.map((x) => x[1])]), [[A('one'), ['https://a.example/2.png', 'https://a.example/3.png']]]);
  assert.match(all.packs[0].e[0][2], /^\/hibiki\/img\//);
  assert.deepEqual((await e.set(A('two'), true)).packs.map((p) => p.name), ['one pack', 'two pack']);
  assert.deepEqual((await e.set(A('one'), false)).packs.map((p) => p.name), ['two pack']);
  s.asked.length = 0;
  assert.deepEqual((await s.make().all()).packs.map((p) => p.name), ['two pack'], 'kept across a restart');
  assert.equal(s.asked.length, 0, 'saved packs need no relay');
  await assert.rejects(e.set('30030:nope:x', true), /not an emoji pack/);
  await assert.rejects(e.set(A('three'), true), /not found/);
});

test('packs: search by name, relays asked once an hour, large packs capped', async () => {
  const big = pack('Big', 1, Array.from({ length: 400 }, (_, i) => ['e' + i, `https://a.example/${i}.png`]));
  assert.equal(parsePack(big).e.length, 300);
  const s = setup([big, pack('Rare Pepe', 1, [['p', 'https://a.example/p.png']]), pack('Empty', 1, [])]), e = s.make();
  assert.deepEqual((await e.find('pepe')).found.map((p) => [p.name, p.n]), [['Rare Pepe pack', 1]]);
  assert.deepEqual((await e.find('')).found.map((p) => p.name), ['Big pack', 'Rare Pepe pack']);
  assert.equal(s.asked.length, 1);
});
