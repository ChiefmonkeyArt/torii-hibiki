// Names and relays: missing profiles are looked up, silent relays are left out, and repeat syncs only ask for what is new.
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
const { HibikiEventDatabase } = await import('../src/eventdb.mjs');
const { makeIngest } = await import('../src/ingest.mjs');
const { parseProfile } = await import('../src/nostr.mjs');

const now = Math.floor(Date.now() / 1000);
const person = () => { const sk = generateSecretKey(); return { pk: getPublicKey(sk), ev: (kind, tags = [], content = '', ago = 60) => finalizeEvent({ kind, tags, content, created_at: now - ago }, sk) }; };
const [me, friend, stranger] = [person(), person(), person()];
const A = 'ws://lists.test', B = 'ws://general.test', SILENT = 'ws://silent.test', NAMES = 'ws://names.test';

test('names and posts arrive even when a relay is silent, and repeat syncs stay small', async () => {
  const post = friend.ev(1, [], 'hello'), reply = stranger.ev(1, [['e', post.id, '', 'root'], ['p', friend.pk]], 'hi');
  relays.set(A, [me.ev(0, [], '{"name":"me"}'), me.ev(3, [['p', friend.pk]]), me.ev(3, [['d', 'odd']], '', 900), friend.ev(3, [['p', me.pk]]), friend.ev(3, [['d', 'odd']], '', 900), friend.ev(10002, [['r', SILENT], ['r', B]])]);
  relays.set(B, [post, reply]);
  relays.set(NAMES, [friend.ev(0, [], '{"name":"Friend"}'), stranger.ev(0, [], '{"name":"Stranger"}')]);
  const store = new EventStore({ database: new HibikiEventDatabase(':memory:') });
  const ing = makeIngest({ cfg: { owner: me.pk, retainDays: 14, engageDays: 7, primaryRelay: '', indexRelays: [A, B, SILENT], profileRelays: [NAMES], maxOutboxRelays: 1, syncMinutes: 60 }, store });
  await ing.tick();
  assert.equal(ing.state.lastError, null);
  assert.deepEqual([...ing.down], [SILENT], 'the silent relay is noticed');
  assert.ok(store.getEvent(post.id), 'the post was read from a relay that answers');
  assert.equal(parseProfile(store.getReplaceable(0, friend.pk)).name, 'Friend', 'found on the profile relay');
  assert.equal(parseProfile(store.getReplaceable(0, stranger.pk)).name, 'Stranger', 'someone who only replied is named too');
  assert.ok(log.every((r) => r.filters.every((f) => !f.authors || f.authors.length <= 250)), 'asked in small parts');

  // Follow lists are kept on disk only: 840 of them fill 100 MB (ADR-0010).
  assert.ok(store.database.getReplaceable(3, friend.pk), 'the follow list was stored');
  assert.ok(!store.memory.getReplaceable(3, friend.pk), 'and is not held in memory');
  assert.equal(ing.hint(friend.pk), B, 'shared links point at a relay that answers');

  log.length = 0;
  await ing.tick();
  const all = log.flatMap((r) => r.filters);
  assert.ok(!all.some((f) => f.kinds?.includes(3)), 'follow lists are not read again');
  assert.ok(!log.some((r) => r.url === SILENT), 'the silent relay is left alone');
  const about = all.filter((f) => f['#e']?.includes(post.id));
  assert.ok(about.length && about.every((f) => f.since > now - 48 * 3600), 'only the latest reactions are asked for');

  // Someone met while reading is looked up on request, then not again within the hour.
  const met = person();
  relays.get(NAMES).push(met.ev(0, [], '{"name":"Met"}'));
  ing.want(met.pk);
  assert.equal(await ing.names(), 1);
  assert.ok(store.getReplaceable(0, met.pk));
  const nobody = person().pk;
  ing.want(nobody); assert.equal(await ing.names(), 1);
  ing.want(nobody); assert.equal(await ing.names(), 0, 'no repeat lookups');
  ing.stop?.();
});

test('a profile website is shown only when it is a plain https address', () => {
  const site = (w) => parseProfile(me.ev(0, [], JSON.stringify({ name: 'x', website: w }))).website;
  assert.equal(site('https://example.com/a'), 'https://example.com/a');
  for (const w of ['http://example.com', 'javascript:alert(1)', 'https://a b', 7, undefined]) assert.equal(site(w), '');
});
