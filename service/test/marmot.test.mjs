// White Noise groups (ADR-0026). The browser's web/marmot.js with throwaway
// accounts, through this node's own carrier. The friend is the toolkit itself,
// and also the real White Noise engine when WN_AGENT=/path/to/wn-agent is given.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { v2 } from 'nostr-tools/nip44';
import * as M from '@internet-privacy/marmot-ts';
import { makeMarmot, checkFilter, checkEvent } from '../src/marmot.ts';
import { relay } from './relay.mjs';

(0, eval)(fs.readFileSync(new URL('../../web/marmot.js', import.meta.url), 'utf8')); // the very file the browser gets
const { engine, memory: db } = globalThis.HibikiMarmot;
const memory = () => { const m = new Map(); return { get: async (k) => structuredClone(m.get(k)), keys: async () => [...m.keys()], put: async (o) => { for (const [k, v] of Object.entries(o)) v === undefined ? m.delete(k) : m.set(k, structuredClone(v)); } }; };
const hex = (b) => Buffer.from(b).toString('hex'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 20000) => { for (const e = Date.now() + ms; Date.now() < e; await wait(200)) { const v = await f(); if (v) return v; } return null; };
const keys = (sk, pressed = {}) => ({ signEvent: async (e) => { pressed.sign = (pressed.sign || 0) + 1; return finalizeEvent(e, sk); }, nip44: { encrypt: async (pk, s) => { pressed.seal = (pressed.seal || 0) + 1; return v2.encrypt(s, v2.utils.getConversationKey(sk, pk)); }, decrypt: async (pk, s) => { pressed.open = (pressed.open || 0) + 1; return v2.decrypt(s, v2.utils.getConversationKey(sk, pk)); } } });

async function world(t) {
  const r = await relay(), done = []; t.after(async () => { for (const f of done) await f(); r.close(); });
  const lists = (pk) => r.evs.filter((e) => e.pubkey === pk && [10002, 10050].includes(e.kind));
  const list = (sk, kind) => finalizeEvent({ kind, created_at: Math.floor(Date.now() / 1000), content: '', tags: [[kind === 10050 ? 'relay' : 'r', r.url]] }, sk);
  const carrier = (owner) => { const n = makeMarmot({ cfg: { owner, indexRelays: [] }, ingest: { query: async () => lists(owner), graph: { ownerRelays: [] } }, ok: (u) => u.startsWith('ws://127.') }); done.push(() => n.close()); return n; };
  return {
    r, done,
    me({ sk = generateSecretKey(), disk = memory(), base = db(), listed = true } = {}) {
      const owner = getPublicKey(sk), pressed = {}, n = carrier(owner), signer = keys(sk, pressed), net = { down: false };
      if (listed && !lists(owner).length) r.evs.push(list(sk, 10002), list(sk, 10050));
      const e = engine({ owner, disk, db: () => base, signer: async () => signer, call: async (route, b) => (net.down && route === 'marmot/read' ? { events: [], down: b.relays } : n.act(route.slice(7), b)) });
      return { ...e, sk, owner, pressed, disk, base, net, says: async (gid) => (await e.room(gid, 500)).items.map((i) => i.content) };
    },
    /** A friend who makes the group, with the toolkit used directly. */
    async friend() {
      const sk = generateSecretKey(), pk = getPublicKey(sk), n = carrier(pk), got = []; r.evs.push(list(sk, 10002), list(sk, 10050));
      const own = { publish: async (rs, ev) => { r.evs.push(ev); return Object.fromEntries(rs.map((u) => [u, { from: u, ok: true }])); }, request: async (rs, f) => (await Promise.all([f].flat().map((y) => n.act('read', { relays: [r.url], filter: y }).then((a) => a.events, () => r.evs.filter((e) => y.kinds.includes(e.kind) && (!y.authors || y.authors.includes(e.pubkey))))))).flat(), subscription: () => ({ subscribe: () => ({ unsubscribe() {} }) }), getUserInboxRelays: async () => [r.url] };
      const c = new M.MarmotClient({ clientId: hex(crypto.getRandomValues(new Uint8Array(32))), database: M.memoryDatabase(), network: own, signer: { getPublicKey: async () => pk, ...keys(sk) } });
      await c.keyPackages.create({ relays: [r.url] });
      return { c, pk, got,
        async make(name, who) { const g = await c.groups.create(name, { relays: [r.url], adminPubkeys: [pk] }); g.on('applicationMessage', (d) => got.push(M.deserializeApplicationData(d))); for (const p of who) await c.groups.invite(g.id, r.evs.filter((e) => e.kind === 30443 && e.pubkey === p).at(-1)); return g; },
        async hear(g) { const h = hex(g.groupData.nostrGroupId); for await (const x of g.ingest(r.evs.filter((e) => e.kind === 445 && e.tags.some((y) => y[1] === h)))) void x; return got.map((m) => m.content); },
        say: (g, content, kind = 9, tags = []) => { const m = M.createChatRumor({ pubkey: pk, content, tags }); return c.groups.send(g.id, M.createApplicationMessageIntent(m)).then(() => m); } };
    },
  };
}

test('the node carries only what White Noise groups need', () => {
  const me = 'a'.repeat(64), other = 'b'.repeat(64);
  assert.equal(checkFilter({ kinds: [445], '#h': [other] }, me).limit, 500);
  assert.equal(checkFilter({ kinds: [1059], '#p': [me], limit: 9999 }, me).limit, 500);
  for (const f of [null, {}, { kinds: [1] }, { kinds: [445] }, { kinds: [445, 1], '#h': [other] }, { kinds: [1059], '#p': [other] }, { kinds: [1059], '#p': [me, other] }, { kinds: [30443], authors: [other] }, { kinds: [445], '#h': ['x'] }, { kinds: [445], '#h': [other], search: 'x' }]) assert.throws(() => checkFilter(f, me));
  const sk = generateSecretKey(), sign = (kind, tags = []) => finalizeEvent({ kind, created_at: 1, tags, content: '' }, sk);
  assert.equal(checkEvent(sign(445, [['h', other]]), me), '');
  assert.equal(checkEvent(sign(10050), getPublicKey(sk)), '');
  for (const e of [null, sign(1), sign(445), sign(10050), sign(30443)]) assert.notEqual(checkEvent(e, me), '');
  assert.equal(checkEvent({ ...JSON.parse(JSON.stringify(sign(445, [['h', other]]))), content: 'changed' }, me), 'bad signature');
});

test('someone joins a group a friend made, chats, and leaves', { timeout: 90000 }, async (t) => {
  const w = await world(t), ann = w.me(), friend = await w.friend();
  assert.deepEqual(await ann.home(), { ready: false, groups: [], invites: [], other: 0 });
  await ann.turnOn();
  t.diagnostic('turning on: ' + JSON.stringify(ann.pressed));
  const g = await friend.make('Allotment', [ann.owner]), gid = hex(g.id);
  const wrap = w.r.evs.find((e) => e.kind === 1059); t.diagnostic(`invite: ${wrap.content.length} characters, ${Math.floor(Date.now() / 1000) - wrap.created_at} s old`);
  const before = { ...ann.pressed };
  await ann.check();
  const [i] = (await ann.home()).invites;
  assert.equal(i.name, 'Allotment'); assert.equal(i.gid, gid); assert.deepEqual(i.by, [friend.pk]); assert.deepEqual([...i.people].sort(), [ann.owner, friend.pk].sort());
  assert.equal(ann.pressed.open - (before.open || 0), 2);
  await ann.check(); assert.equal(ann.pressed.open - (before.open || 0), 2, 'a letter is opened once');
  assert.equal(await ann.answer(i.id, true), gid);
  const quiet = { ...ann.pressed };
  const m = await friend.say(g, 'Hello Ann'); await ann.sync();
  assert.deepEqual(await ann.says(gid), ['Hello Ann']);
  assert.equal((await ann.home()).groups[0].un >= 0, true);
  await ann.send(gid, 9, 'Hello back', [['q', m.id, '', friend.pk]]);
  await ann.send(gid, 7, '+', [['e', m.id, '', friend.pk], ['p', friend.pk], ['k', '9']]);
  assert.deepEqual((await friend.hear(g)).sort(), ['+', 'Hello back']);
  const room = await ann.room(gid); assert.equal(room.people.length, 2); assert.deepEqual(room.admins, [friend.pk]); assert.equal(room.items.find((y) => y.id === m.id).rx[0][1], 1); assert.equal(room.items.find((y) => y.content === 'Hello back').re, m.id);
  assert.deepEqual(ann.pressed, quiet, 'chatting needs no signer');

  ann.net.down = true; await assert.rejects(ann.sync(), /not answering/); ann.net.down = false;
  await friend.say(g, 'While you were away'); await ann.sync(); assert.ok((await ann.says(gid)).includes('While you were away'));

  const again = w.me({ sk: ann.sk, disk: ann.disk, base: ann.base }); // the page is opened again
  await friend.say(g, 'After a restart'); await again.sync();
  assert.deepEqual((await again.says(gid)).sort(), ['After a restart', 'Hello Ann', 'Hello back', 'While you were away']);
  await again.leave(gid); assert.equal((await again.home()).groups.length, 0);
});

test('a declined invite is gone', { timeout: 60000 }, async (t) => {
  const w = await world(t), ann = w.me(), friend = await w.friend();
  await ann.turnOn(); await friend.make('No thanks', [ann.owner]); await ann.check();
  const [i] = (await ann.home()).invites; await ann.answer(i.id, false); await ann.check();
  assert.deepEqual((await ann.home()).invites, []);
});

/** The real engine, as its own process. */
async function real(w) {
  const WN = process.env.WN_AGENT, home = fs.mkdtempSync(path.join(os.tmpdir(), 'wn')), got = [], p = spawn(WN, ['--home', home, '--relay', w.r.url, '--allow-loopback-relays'], { stdio: 'ignore' });
  w.done.push(() => { p.kill(); fs.rmSync(home, { recursive: true, force: true }); });
  const ask = (q, on) => new Promise((ok, no) => { const s = net.connect(home + '/dev/wn-agent.sock'); let b = ''; s.on('error', no); s.write(JSON.stringify({ marmot_agent_control: 'marmot.agent-control.v2', id: randomUUID(), ...q }) + '\n'); s.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); if (on) on(m); else { s.end(); ok(m); } } }); if (on) { s.on('connect', () => ok(s)); w.done.unshift(() => s.destroy()); } });
  await until(() => ask({ type: 'account_list' }).catch(() => null));
  const b = await new Promise((ok) => { const q = spawn(WN, ['bootstrap', '--json', '--home', home, '--relay', w.r.url, '--invite-policy', 'any-authenticated']); let o = ''; q.stdout.on('data', (d) => { o += d; }); q.on('close', () => ok(o)); });
  const pk = b.match(/"account_id_hex":\s*"([0-9a-f]{64})"/)[1]; await ask({ type: 'subscribe_inbound', account_id_hex: pk, group_id_hex: null }, (m) => got.push(m));
  return { pk, got, ask, make: async (name, members) => { const r = await ask({ type: 'group_create', account_id_hex: pk, name, members }); assert.ok(r.group_id_hex, JSON.stringify(r)); return r.group_id_hex; }, say: (gid, text, re = null) => ask({ type: 'send_final', account_id_hex: pk, group_id_hex: gid, text, reply_to_message_id_hex: re, idempotency_key: randomUUID() }), heard: (s) => until(() => got.find((m) => m.type === 'inbound_message' && m.message.text === s)) };
}
test('with the real White Noise engine', { timeout: 180000, skip: !process.env.WN_AGENT && 'WN_AGENT is not set' }, async (t) => {
  const w = await world(t), ann = w.me(), wn = await real(w);
  await ann.turnOn();
  const gid = await wn.make('From the phone', [ann.owner]);
  const i = await until(async () => { await ann.check(); return (await ann.home()).invites[0]; });
  const wrap = w.r.evs.find((e) => e.kind === 1059 && e.tags.some((y) => y[1] === ann.owner)); t.diagnostic(`invite: ${wrap.content.length} characters, ${Math.floor(Date.now() / 1000) - wrap.created_at} s old, people ${i?.people.length}`);
  assert.equal(i.name, 'From the phone'); assert.equal(await ann.answer(i.id, true), gid);
  await wn.say(gid, 'hi from the phone'); assert.ok(await until(async () => { await ann.sync(); return (await ann.says(gid)).includes('hi from the phone'); }));
  const m = (await ann.room(gid)).items[0];
  await ann.send(gid, 9, 'hi from Hibiki', [['q', m.id, '', wn.pk]]); const h = await wn.heard('hi from Hibiki'); assert.ok(h); t.diagnostic('reply seen as ' + JSON.stringify(h.message).slice(0, 600));
  await ann.send(gid, 7, '+', [['e', m.id, '', wn.pk], ['p', wn.pk], ['k', '9']]);
  await wn.say(gid, 'a reply from the phone', (await ann.room(gid)).items[1].id);
  assert.ok(await until(async () => { await ann.sync(); return (await ann.room(gid)).items.some((y) => y.content === 'a reply from the phone' && y.re); }), 'replies keep their place');
  // A backup put back takes new keys first; White Noise has to accept that.
  await ann.reopen([gid]); await ann.sync(); assert.deepEqual(await ann.disk.get('stale'), []);
  await ann.send(gid, 9, 'after new keys', []); assert.ok(await wn.heard('after new keys'), 'White Noise follows the new keys');
  await wn.say(gid, 'still with you'); assert.ok(await until(async () => { await ann.sync(); return (await ann.says(gid)).includes('still with you'); }));
  await ann.leave(gid); await wait(3000); t.diagnostic('after leaving: ' + JSON.stringify(await wn.ask({ type: 'group_members', account_id_hex: wn.pk, group_id_hex: gid })).slice(0, 500));
});
