// The wallet transport on its own (ADR-0001 section 9): a request leaves once its relays listen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';

// Stand-in relays: `eose` ms until one says it is listening (-1: never), `refuse` closes at once.
const relays = new Map();
let order = [];
globalThis.WebSocket = class extends EventTarget {
  constructor(url) {
    super(); this.url = String(url).replace(/\/$/, ''); this.readyState = 0;
    setTimeout(() => {
      if (relays.get(this.url).refuse) { this.readyState = 3; this.emit('error', new Event('error')); this.emit('close', Object.assign(new Event('close'), { code: 1006 })); return; }
      this.readyState = 1; this.emit('open', new Event('open'));
    }, 1);
  }
  emit(type, ev) { this[`on${type}`]?.(ev); this.dispatchEvent(ev); }
  say(m) { this.emit('message', new MessageEvent('message', { data: JSON.stringify(m) })); }
  send(text) {
    const [verb, id] = JSON.parse(text), r = relays.get(this.url);
    if (verb === 'REQ') { r.sub = { ws: this, id }; if (r.eose >= 0) setTimeout(() => { order.push(`listening ${this.url}`); this.say(['EOSE', id]); }, r.eose); }
    if (verb === 'EVENT') { order.push(`request ${this.url}`); this.say(['OK', id.id, true, '']); if (r.wallet) r.sub.ws.say(['EVENT', r.sub.id, r.wallet(id)]); }
  }
  close() { this.readyState = 3; }
};
const { EventStore } = await import('applesauce-core');
const { HibikiEventDatabase } = await import('../src/eventdb.mjs');
const { makeIngest } = await import('../src/ingest.mjs');
const { makeNwc } = await import('../src/nwc.mjs');

const conn = generateSecretKey(), walletSk = generateSecretKey(), wallet = getPublicKey(walletSk), now = () => Math.floor(Date.now() / 1000);
const request = () => finalizeEvent({ kind: 23194, created_at: now(), tags: [['p', wallet]], content: 'sealed' + Math.random() }, conn);
const reply = (req) => finalizeEvent({ kind: 23195, created_at: now(), tags: [['p', req.pubkey], ['e', req.id]], content: 'sealed' }, walletSk);
const ingest = makeIngest({ cfg: { owner: getPublicKey(conn), primaryRelay: '', indexRelays: [], profileRelays: [], syncMinutes: 60 }, store: new EventStore({ database: new HibikiEventDatabase(':memory:') }) });
const nwc = makeNwc({ transport: ingest.nwcTransport });
const run = async (list) => { order = []; const req = request(), t = Date.now(), r = await nwc.request(list, req, 6000); assert.ok(r.tags.some((x) => x[1] === req.id)); return Date.now() - t; };

test('a wallet request is sent as soon as its relay is listening', async () => {
  relays.set('wss://one.test', { eose: 20, wallet: reply });
  const ms = await run(['wss://one.test']);
  assert.deepEqual(order, ['listening wss://one.test', 'request wss://one.test']);
  assert.ok(ms < 1000, `${ms} ms`);
});
test('with several relays it waits for each, so no answer is missed', async () => {
  relays.set('wss://quick.test', { eose: 5 }); relays.set('wss://slow.test', { eose: 300, wallet: reply });
  const ms = await run(['wss://quick.test', 'wss://slow.test']);
  assert.deepEqual(order.slice(0, 2), ['listening wss://quick.test', 'listening wss://slow.test']);
  assert.ok(ms >= 290 && ms < 1500, `${ms} ms`);
});
test('a relay that never says it is listening, or refuses, holds a request for 2.5 seconds at most', async () => {
  relays.set('wss://mute.test', { eose: -1, wallet: reply }); relays.set('wss://gone.test', { refuse: true });
  for (const list of [['wss://mute.test'], ['wss://gone.test', 'wss://one.test']]) { const ms = await run(list); assert.ok(ms < 3000, `${ms} ms`); }
});
