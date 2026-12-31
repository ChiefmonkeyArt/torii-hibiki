// The wallet box (web/wallet.js): a new link is tried before it is kept (ADR-0017).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const link = (c) => `nostr+walletconnect://${c.repeat(64)}?relay=wss://relay.example.com&secret=${'1'.repeat(64)}`;

function wallet({ answer, publish = async () => ({}) }) {
  const mem = new Map(), kv = {}, calls = [];
  const ctx = vm.createContext({ window: {}, URLSearchParams, console,
    sessionStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) } });
  vm.runInContext(fs.readFileSync(new URL('../../web/wallet.js', import.meta.url), 'utf8'), ctx);
  const w = ctx.window.HibikiWallet({
    call: async (path, o) => {
      calls.push([path, o?.body && JSON.parse(o.body)]);
      if (path === 'nwc/info') return { found: true, methods: ['pay_invoice'], encryption: ['nip04'] };
      if (path === 'nwc/request') return answer(JSON.parse(o.body));
      return publish();
    },
    store: { get: (k, d) => kv[k] ?? d, set: (k, v) => { kv[k] = v; } },
    sign: async (kind, tags, content) => ({ kind, tags, content }),
    lib: async () => ({ sign: () => ({ id: 'r' }), enc: () => 'x', verify: () => true, dec: () => JSON.stringify({ result: { alias: 'Test' } }) }),
    nostr: () => ({ nip44: { encrypt: async (_, s) => s } }), owner: () => 'o', push: () => {},
  });
  return { w, mem, kv, calls };
}
const ok = (c) => async () => ({ event: { pubkey: c.repeat(64), tags: [['e', 'r']], content: '' } });
const limits = { tap: 21, cap: 500, daily: 5000 };

test('connecting says what it is doing, and asks for the short wait', async () => {
  const said = [], { w, calls } = wallet({ answer: ok('a') });
  assert.equal(await w._connect(link('a'), limits, (t) => said.push(t)), 'npub');
  assert.deepEqual(said.map((s) => s.split(' ')[0]), ['Looking', 'Waiting', 'Your']);
  assert.equal(calls.find((c) => c[0] === 'nwc/request')[1].check, true);
  await w.pay('lnbc1').catch(() => {});
  assert.equal(calls.filter((c) => c[0] === 'nwc/request').at(-1)[1].check, undefined, 'a payment keeps the long wait');
});

test('a link that fails, or cannot be saved, leaves the wallet you had', async () => {
  let answer = ok('a'), publish = async () => ({});
  const { w, mem, kv } = wallet({ answer: (b) => answer(b), publish: () => publish() });
  await w._connect(link('a'), limits, () => {});
  const before = [mem.get('hibiki.nwc'), JSON.stringify(kv.walletlimits), JSON.stringify(w.state())];
  const same = () => assert.deepEqual([mem.get('hibiki.nwc'), JSON.stringify(kv.walletlimits), JSON.stringify(w.state())], before);
  answer = async () => { throw Object.assign(new Error('late'), { status: 504 }); };
  await assert.rejects(w._connect(link('b'), { tap: 99 }, () => {}), /leave it open and try again/); same();
  answer = ok('b'); publish = async () => { throw new Error('refused'); };
  await assert.rejects(w._connect(link('b'), { tap: 99 }, () => {}), /refused/); same();
});
