// Choosing people to invite (ADR-0025): how you are tied, how well known they are, copied names and pasted keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { matchFilters } from 'nostr-tools/filter';

// A stand-in for the relays: each address has its own events; 'silent' ones never answer.
const relays = new Map(), log = [];
globalThis.WebSocket = class extends EventTarget {
  constructor(url) {
    super(); this.url = String(url).replace(/\/$/, ''); this.readyState = 0;
    setTimeout(() => { this.readyState = 1; this.emit('open', new Event('open')); }, 1);
  }
  emit(type, ev) { this[`on${type}`]?.(ev); this.dispatchEvent(ev); }
  send(text) {
    const [verb, id, ...filters] = JSON.parse(text), have = relays.get(this.url);
    if (verb !== 'REQ' || !have) return;
    log.push({ url: this.url, filters });
    const out = have.filter((e) => matchFilters(filters, e)).map((e) => ['EVENT', id, e]);
    for (const m of [...out, ['EOSE', id]]) setTimeout(() => this.emit('message', new MessageEvent('message', { data: JSON.stringify(m) })), 1);
  }
  close() { this.readyState = 3; }
};
const { EventStore } = await import('applesauce-core');
const { HibikiEventDatabase } = await import('../src/eventdb.ts');
const { makeIngest } = await import('../src/ingest.ts');
const { parseProfile } = await import('../src/nostr.ts');

const { makeFeed } = await import('../src/feed.ts');
const { makeSigner } = await import('../src/signer.ts');

const now = Math.floor(Date.now() / 1000), A = 'ws://lists.test', B = 'ws://general.test';
const person = () => { const sk = generateSecretKey(); return { pk: getPublicKey(sk), ev: (kind, tags = [], content = '') => finalizeEvent({ kind, tags, content, created_at: now - 60 }, sk) }; };

test('the list says who is who', async () => {
  const [me, both, known, copy, shop, stranger, thief] = Array.from({ length: 7 }, person);
  const list = (who, ...of) => who.ev(3, of.map((x) => ['p', x.pk])), named = (who, name, more = {}) => who.ev(0, [], JSON.stringify({ name, ...more }));
  relays.set(A, [list(me, both, known, copy, shop), list(both, me, known, shop, stranger), list(known, known, both), list(copy, me, known), list(shop, known),
    named(both, 'Maya'), named(known, 'Kofi', { picture: 'http://img.example/k.png' }), named(copy, 'kofi ⚡', { image: 'https://img.example/k.png' }), named(shop, 'Kettle'), list(stranger, me), named(stranger, 'Ines'), named(thief, 'KOFI')]);
  relays.set(B, []);
  const cfg = { owner: me.pk, retainDays: 14, engageDays: 7, primaryRelay: '', indexRelays: [A, B], profileRelays: [A], maxOutboxRelays: 1, syncMinutes: 60 };
  const store = new EventStore({ database: new HibikiEventDatabase(':memory:') }), ingest = makeIngest({ cfg, store });
  const feed = makeFeed({ cfg, store, ingest, signer: makeSigner('ab'.repeat(32), '/hibiki') });
  ingest.graph.follows = new Set([both.pk]);
  assert.equal(feed.people('')[0].trust, null, 'nobody is scored before the first count');

  await ingest.tick();
  const all = feed.people(''), of = (p) => all.find((x) => x.pk === p.pk), tie = (p) => [p.you, p.back, p.by];
  assert.equal(all[0].pk, known.pk, 'the best known comes first');
  assert.deepEqual(tie(of(known)), [true, false, 3], 'following yourself does not count');
  assert.deepEqual(tie(of(both)), [true, true, 1]);
  assert.deepEqual(tie(of(copy)), [true, true, 0]);
  assert.equal(of(known).trust, 100); assert.equal(of(both).trust, 50); assert.equal(of(copy).trust, 0);
  assert.ok(of(copy).twin && !of(known).twin && !of(both).twin, 'only the less known of two alike names is marked');
  assert.ok(of(known).pic && of(copy).pic, 'http and "image" pictures are shown');
  assert.deepEqual(feed.people('kof').map((p) => p.pk), [known.pk, copy.pk]);
  assert.equal(feed.people('ines').length, 0, 'a stranger is never found by name');

  await ingest.fetchCard(stranger.pk); await ingest.fetchCard(thief.pk);
  const [s] = feed.people(stranger.pk), [t] = feed.people(thief.pk);
  assert.equal(s.name, 'Ines'); assert.deepEqual(tie(s), [false, true, 1], 'a pasted key shows the same facts');
  assert.deepEqual([...tie(t), t.trust, t.twin], [false, false, 0, 0, true]);
});
