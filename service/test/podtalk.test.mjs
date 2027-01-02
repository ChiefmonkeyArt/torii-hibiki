// Podcast comments, split payments and streaming sats (ADR-0019), with a pretend wallet and pretend wallet servers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { divide, makePodTalk } from '../src/podtalk.ts';
import { fakeInvoice } from './helpers.mjs';

const H = 'a'.repeat(64), SHOW = '1'.repeat(16), EP = '2'.repeat(16), tick = () => new Promise((r) => setTimeout(r, 5));
const to = [{ name: 'Host', address: 'host@pay.example', split: 98 }, { name: 'App', address: 'app@pay.example', split: 2 }];

test('shares are whole sats that add up exactly', () => {
  for (const n of [1, 7, 21, 100, 999, 5000]) assert.equal(divide(n, to).reduce((a, p) => a + p.sats, 0), n);
  assert.deepEqual(divide(100, to).map((p) => p.sats), [98, 2]); assert.deepEqual(divide(10, to).map((p) => p.sats), [10], 'a share under one sat gets none');
  assert.equal(divide(10, [...to, { name: 'Host again', address: 'HOST@pay.example', split: 1 }]).length, 1, 'one address is paid once');
});

function talk(answer, evs = []) {
  const about = () => ({ guid: 'g1', title: 'Ep', by: 'Show', show: SHOW, link: 'https://show.example/1', pay: { to, left: [] } });
  return makePodTalk({ cfg: { primaryRelay: 'wss://r.example', indexRelays: [] }, pods: { about }, profile: (pk) => ({ name: pk.slice(0, 4) }), counts: () => new Map(), get: async (u) => answer(new URL(u)),
    ingest: { graph: { ownerRelays: [], mutes: new Set(['c'.repeat(64)]) }, query: async () => evs, names: async () => {} } });
}
const server = (u) => !u.pathname.startsWith('/cb') ? { tag: 'payRequest', callback: 'https://pay.example/cb' + u.pathname, minSendable: 1000, maxSendable: 1e9, commentAllowed: 200 } : { pr: fakeInvoice(`lnbc${Number(u.searchParams.get('amount')) / 100}n`, H) };

test('each share gets a checked invoice; a wrong amount or a failing server is named and left out', async () => {
  const seen = [], ok = await talk((u) => { seen.push(u.searchParams.get('comment')); return server(u); }).invoices({ id: EP, sats: 100, text: 'Great' });
  assert.deepEqual(ok.parts.map((p) => p.sats), [98, 2]); assert.equal(ok.failed.length, 0); assert.ok(seen.some((c) => c === 'Great \u00B7 Show: Ep \u00B7 sent from Hibiki'));
  const bad = await talk((u) => (u.pathname.includes('/cb') && u.pathname.includes('host') ? { pr: fakeInvoice('lnbc1m', H) } : server(u))).invoices({ id: EP, sats: 100 });
  assert.deepEqual(bad.parts.map((p) => p.name), ['App']); assert.match(bad.failed[0].why, /another amount/);
  await assert.rejects(talk(server).invoices({ id: EP, sats: 1.5 }), /bad amount/);
});

test('comments come newest first, without muted people, whatever amount they claim', async () => {
  const ev = (id, pk, at, tags = []) => ({ id, pubkey: pk.repeat(64), created_at: at, content: 'hi', tags });
  const r = await talk(server, [ev('x', 'a', 10, [['amount', '9000000']]), ev('y', 'b', 20), ev('z', 'c', 30), ev('y', 'b', 20)]).list(EP);
  assert.deepEqual(r.list.map((c) => [c.id, c.sats]), [['y', 0], ['x', 9000]]);
});

// The trusted page's own code, as the browser loads it.
function page({ parts = [{ name: 'Host', sats: 98, pr: 'a' }, { name: 'App', sats: 2, pr: 'b' }], fail = [], publish = true, ready = true, pressed = true, spent = 0 } = {}) {
  const log = [], kv = {}, said = [], st = { cap: 1000, daily: 10000, tap: 21, spent }; let clock = 1e12;
  const win = {}, D = class extends Date { static now() { return clock; } };
  vm.runInNewContext(fs.readFileSync(new URL('../../web/podpay.js', import.meta.url), 'utf8'), { window: win, Date: D, Promise, Error, Object, Number, String, Math, JSON });
  const wallet = { ready: () => ready, unlock: async () => {}, state: () => st, room: (n) => n <= st.cap && st.spent + n <= st.daily, say: (t) => said.push(t),
    split: async (l) => { let paid = 0; for (const p of l) if (!fail.includes(p.name)) { log.push('pay ' + p.sats); paid += p.sats; } st.spent += paid; return { paid }; } };
  const P = win.HibikiPodPay({ store: { get: (k, d) => (k in kv ? kv[k] : d), set: (k, v) => { kv[k] = v; } }, wallet, push() {}, pressed: () => pressed,
    call: async (p, o) => { if (p === 'pod/pay') { log.push('invoice ' + JSON.parse(o.body).sats); return { by: 'Show', show: SHOW, guid: 'g1', link: 'https://show.example/1', parts, failed: [] }; } if (!publish) throw new Error('down'); log.push('post ' + JSON.parse(o.body).tags.find((t) => t[0] === 'amount')[1]); },
    sign: async (kind, tags, content) => { log.push('sign'); return { id: 'e1', kind, tags, content }; }, ask: async (d) => { log.push(d.skip ? 'no question' : 'ask'); } });
  return { P, log, said, kv, st, play: async (s, times = 1) => { for (let i = 0; i < times; i++) { clock += 30000; P.played({ show: SHOW, id: EP, s }); await tick(); } } };
}

test('a zap with a comment signs, pays, then posts; the post shows what was really paid', async () => {
  let p = page(); const r = await p.P.zap({ id: EP, sats: 100, text: 'Great' });
  assert.deepEqual([r.sats, r.id], [100, 'e1']); assert.deepEqual(p.log, ['invoice 100', 'no question', 'sign', 'pay 98', 'pay 2', 'post 100000']);
  p = page({ fail: ['App'] }); await p.P.zap({ id: EP, sats: 100, text: 'Great' }); assert.equal(p.log.at(-1), 'post 98000');
  p = page({ fail: ['App', 'Host'] }); await assert.rejects(p.P.zap({ id: EP, sats: 100, text: 'Great' }), /cancelled/); assert.ok(!p.log.some((l) => /post/.test(l)));
  p = page({ publish: false }); assert.equal((await p.P.zap({ id: EP, sats: 100, text: 'Great' })).lost, true);
});
test('a zap cannot be raised, pressed twice, or skip the question over the limit', async () => {
  let p = page({ parts: [{ name: 'Host', sats: 101, pr: 'a' }] }); await assert.rejects(p.P.zap({ id: EP, sats: 100 }), /do not add up/); assert.ok(!p.log.some((l) => /pay/.test(l)));
  p = page(); const one = p.P.zap({ id: EP, sats: 100 }); await assert.rejects(p.P.zap({ id: EP, sats: 100 }), /cancelled/); await one; assert.equal(p.log.filter((l) => l === 'pay 98').length, 1);
  p = page({ spent: 9950 }); await p.P.zap({ id: EP, sats: 100 }); assert.ok(p.log.includes('ask'));
  p = page({ pressed: false }); await p.P.zap({ id: EP, sats: 100 }); assert.ok(p.log.includes('ask'));
  await assert.rejects(page({ ready: false }).P.zap({ id: EP, sats: 100 }), /nowallet/);
});
test('streaming is off until pressed, pays each ten minutes really played, and stops at the limits', async () => {
  let p = page({ parts: [{ name: 'Host', sats: 100, pr: 'a' }] });
  await p.play(30, 30); assert.equal(p.log.length, 0, 'off');
  await assert.rejects(page({ pressed: false }).P.set({ show: SHOW, n: 10 }), /cancelled/); await assert.rejects(p.P.set({ show: SHOW, n: 5000 }), /bad rate/);
  await p.P.set({ show: SHOW, n: 10 }); await p.play(30, 19); assert.equal(p.log.length, 0, 'nine and a half minutes'); await p.play(30, 1); assert.deepEqual(p.log, ['invoice 100', 'pay 100']);
  await p.play(99999, 19); assert.equal(p.log.length, 2, 'a page that lies is held to the clock'); 
  p.st.spent = 10000; await p.play(30, 25); assert.equal(p.log.length, 2); assert.equal(p.said.length, 1); assert.equal(p.P.state().held, true);
  await p.P.set({ show: SHOW, n: 0 }); assert.deepEqual({ ...p.P.state().rates }, {});
});
test('split payments give back what the wallet refused, and stop when it does not answer', async () => {
  const el = () => ({ appendChild() {}, append() {}, setAttribute() {}, remove() {}, classList: { add() {} }, set textContent(t) { said.push(t); } }), kv = {}; let said = [], reply = {};
  const win = {}, pk = 'b'.repeat(64);
  vm.runInNewContext(fs.readFileSync(new URL('../../web/wallet.js', import.meta.url), 'utf8'), { window: win, URLSearchParams, Date, Promise, Error, JSON, setTimeout() {}, clearTimeout() {}, document: { createElement: el, body: el() }, sessionStorage: { getItem: () => null, setItem() {} } });
  kv['nwc.local'] = { uri: `nostr+walletconnect://${pk}?relay=wss://r.example&secret=${'c'.repeat(64)}` };
  const asked = [], W = win.HibikiWallet({ store: { get: (k, d) => (k in kv ? kv[k] : d), set: (k, v) => { kv[k] = v; } }, push() {}, nostr: () => null, owner: () => pk,
    lib: async () => ({ sign: (e) => ({ ...e, id: 'q' }), enc: (s, a, b, t) => t, dec: (s, a, b, t) => t, verify: () => true }),
    call: async (p, o) => { const pr = JSON.parse(JSON.parse(o.body).ev.content).params.invoice; asked.push(pr); if (reply[pr] === 'silent') throw new Error('your wallet did not answer'); return { event: { pubkey: pk, tags: [['e', 'q']], content: JSON.stringify(reply[pr] ? { error: { code: 'NO', message: 'no route' } } : { result: {} }) } }; } });
  await W.unlock(); const parts = [{ sats: 90, pr: 'a' }, { sats: 8, pr: 'b' }, { sats: 2, pr: 'c' }];
  assert.equal((await W.split(parts, 'Show', ['Zapping', 'Zapped'])).paid, 100); assert.equal(W.state().spent, 100);
  reply = { b: 'no' }; assert.equal((await W.split(parts, 'Show', ['Zapping', 'Zapped'])).paid, 92); assert.equal(W.state().spent, 192); assert.match(said.at(-1), /no route/);
  asked.length = 0; reply = { b: 'silent' }; assert.equal((await W.split(parts, 'Show', ['Zapping', 'Zapped'])).paid, 90); assert.deepEqual(asked, ['a', 'b']); assert.equal(W.state().spent, 290, 'the part that may still be paid stays counted'); assert.match(said.at(-1), /may still pay 8 sats/);
});

test('the circle: posts that name an episode, with counts, and nobody you muted or do not follow', async () => {
  const A = 'a'.repeat(64), B = 'b'.repeat(64), M = 'c'.repeat(64), X = 'd'.repeat(64), t = Math.floor(Date.now() / 1000), asked = [];
  const post = (id, pubkey, guid, content, extra = []) => ({ id, pubkey, kind: 1, created_at: t - 60, content, tags: [['i', 'podcast:item:guid:' + guid, 'https://fountain.fm/episode/' + guid], ['k', 'podcast:item:guid'], ...extra] });
  const evs = [post('1', A, 'g1', '\u26a1 Boosted 420 sats\nA good hour https://x.example', [['amount', '420000']]), post('2', B, 'g1', 'Listen to this one'), post('3', M, 'g1', 'muted'), post('4', X, 'g1', 'stranger'), post('5', B, 'g2', 'Elsewhere, and worth it'), post('6', A, 'g3', 'No name for this one')];
  const p = makePodTalk({ cfg: { primaryRelay: 'wss://r.example', indexRelays: [] }, profile: (pk) => ({ name: pk.slice(0, 4) }), counts: () => new Map([['1', { ge: 5, rp: 1, z: 21, replies: 2 }]]),
    pods: { about: () => ({}), byGuid: (g) => (g === 'g1' ? { id: EP, by: 'Show' } : null), linked: async (u) => (/g2$/.test(u) ? { url: u, show: 'Other', title: 'Ep', art: '' } : null) },
    ingest: { graph: { ownerRelays: [], follows: new Set([A, B, M]), mutes: new Set([M]) }, query: async (r, f) => { asked.push(f); return f[0]['#k'] ? evs : []; }, names: async () => {} } });
  const [r] = await Promise.all([p.circle(), p.circle()]);
  assert.equal(asked.length, 2, 'two pages at once ask once'); await p.circle(); assert.equal(asked.length, 2, 'and not again straight away');
  assert.deepEqual(r.top.map((x) => x.key), ['g1', 'g2'], 'an episode without a name is left out');
  const g = r.top[0]; assert.deepEqual([g.by.length, g.likes, g.reposts, g.replies, g.sats], [2, 3, 1, 2, 441]); assert.ok(!('score' in g) || g.score > 0);
  assert.deepEqual(r.live.map((x) => x.how).sort(), ['boost', 'share', 'share']); assert.equal(r.live.find((x) => x.how === 'boost').text, 'A good hour');
  assert.ok(!r.profiles[M] && !r.profiles[X]);
});
