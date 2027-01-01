// Private groups (ADR-0022). The browser's web/cordn.js with throwaway
// accounts, through this node's own relay hop. Against a small stand-in
// coordinator, or a real one: CORDN_SERVER=/path/to/cordn-server npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { v2 } from 'nostr-tools/nip44';
import { bytesToHex } from '@noble/hashes/utils.js';
import { makeCordn, checkSealed } from '../src/cordn.ts';
import { local, relay } from './relay.mjs';
import { standIn } from './coordinator.mjs';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { makeKeep } from '../src/keep.ts';

(0, eval)(fs.readFileSync(new URL('../../web/cordn.js', import.meta.url), 'utf8')); // the very file the browser gets
const other = await build({ entryPoints: [fileURLToPath(new URL('../../tools/cordn/link.ts', import.meta.url))], bundle: true, format: 'esm', target: 'es2022', write: false, nodePaths: [fileURLToPath(new URL('../node_modules', import.meta.url))] });
const { makeLink: otherApp } = await import('data:text/javascript;base64,' + Buffer.from(other.outputFiles[0].text).toString('base64')); // speaks for another Cordn app
const makeEngine = globalThis.HibikiCordn.engine;
const memory = () => { const m = new Map(); return { m, get: async (k) => structuredClone(m.get(k)), keys: async () => [...m.keys()], put: async (o) => { for (const [k, v] of Object.entries(o)) v === undefined ? m.delete(k) : m.set(k, structuredClone(v)); } }; };

async function world(t) {
  const r = await relay(), csk = generateSecretKey(), coord = getPublicKey(csk), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cordn-')), file = path.join(dir, 'c.sqlite');
  let server;
  if (process.env.CORDN_SERVER) {
    server = spawn(process.env.CORDN_SERVER, [], { stdio: 'ignore', env: { ...process.env, CORDN_SERVER_PRIVATE_KEY: bytesToHex(csk), CORDN_RELAY_URLS: r.url, CORDN_STORAGE_BACKEND: 'sqlite', CORDN_SQLITE_PATH: file, CORDN_ANNOUNCED: 'false' } });
    await new Promise((ok) => setTimeout(ok, 1500));
  } else server = await standIn(r.url, csk);
  const nodes = [];
  t.after(() => { for (const n of nodes) n.close(); server.kill(); r.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return {
    coord, file, relay: r, server,
    person(disk = memory(), sk = generateSecretKey(), keep = null) {
      const owner = getPublicKey(sk), lose = { n: 0 }, pressed = { sign: 0, open: 0, seal: 0 };
      const node = makeCordn({ cfg: { cordn: { key: coord, relays: ['wss://stand-in.example'] } }, connect: (_, pk, on) => local(r.url, 21059, pk, on) }); nodes.push(node);
      const signer = { signEvent: async (e) => { pressed.sign++; return finalizeEvent(e, sk); }, nip44: { encrypt: async (pk, s) => { pressed.seal++; return v2.encrypt(s, v2.utils.getConversationKey(sk, pk)); }, decrypt: async (pk, s) => { pressed.open++; return v2.decrypt(s, v2.utils.getConversationKey(sk, pk)); } } };
      const e = makeEngine({ owner, coord, signer: async () => signer, disk,
        call: async (route, b) => { if (route === 'cordn/keep') return keep.act(b); const r = await node.act(route.slice(6), b); if (lose.n && route === 'cordn/send' && !--lose.n) throw Object.assign(new Error('lost'), { status: 502 }); return r; } });
      const knock = async (gid) => otherApp({ owner, coord, signer: async () => signer, call: (route, b) => node.act(route.slice(6), b) })('join_request_store', { gid, kp_ref: (await disk.get('cards')).at(-1).ref }, true); // someone opens the link
      return { ...e, knock, owner, sk, disk, pressed, lose, says: async (gid) => (await e.room(gid, 500)).items.filter((i) => !i.note).map((i) => i.content) };
    },
  };
}

test('two people chat in private; someone removed reads nothing that follows; a backup brings it all back', { timeout: 90000 }, async (t) => {
  const w = await world(t), ann = w.person(), bob = w.person(), cat = w.person();
  await Promise.all([ann, bob, cat].map((p) => p.turnOn()));
  assert.deepEqual(ann.pressed, { sign: 2, open: 1, seal: 1 }, 'turning on: two signatures, one unlock and one lock for backups');
  assert.deepEqual(await ann.ready([bob.owner, cat.owner, 'f'.repeat(64)]), [bob.owner, cat.owner]);

  const { gid, why } = await ann.create('Garden', 'Seeds and weather', [bob.owner, cat.owner]);
  assert.equal(why, '');
  assert.deepEqual(ann.pressed, { sign: 2, open: 1, seal: 1 }, 'making a group and inviting needs no signer');
  for (const p of [bob, cat]) {
    await p.check();
    const [i] = (await p.home()).invites;
    assert.equal(i.name, 'Garden'); assert.equal(i.people.length, 3); assert.deepEqual(i.by, [ann.owner]);
    assert.equal(await p.answer(i.id, true), gid);
  }
  assert.deepEqual((await ann.room(gid)).unsure, [], 'everyone has shown their key is theirs');
  const before = { ...bob.pressed };
  await bob.send(gid, 9, 'Hello from Bob', []);
  await ann.sync();
  const [hello] = (await ann.room(gid)).items.filter((i) => !i.note);
  await ann.send(gid, 9, 'Hello Bob', [['q', hello.id, '', hello.pubkey]]);
  await ann.send(gid, 7, '+', [['e', hello.id, '', hello.pubkey], ['p', hello.pubkey], ['k', '9']]);
  await bob.sync(); await cat.sync();
  for (const p of [ann, bob, cat]) assert.deepEqual(await p.says(gid), ['Hello from Bob', 'Hello Bob']);
  const seen = (await bob.room(gid)).items.filter((i) => !i.note);
  assert.equal(seen[0].rx[0][1], 1); assert.equal(seen[1].re, hello.id);
  assert.deepEqual(bob.pressed, before, 'chatting needs no signer');

  await assert.rejects(bob.remove(gid, cat.owner), /only an admin/);
  await ann.remove(gid, cat.owner);
  await ann.send(gid, 9, 'Only for two', []);
  await bob.sync(); await cat.sync();
  assert.deepEqual(await bob.says(gid), ['Hello from Bob', 'Hello Bob', 'Only for two']);
  assert.deepEqual(await cat.says(gid), ['Hello from Bob', 'Hello Bob']);
  assert.equal((await cat.room(gid)).g.on, 'gone');
  await assert.rejects(cat.send(gid, 9, 'still here', []), /no longer in this group/);

  const held = process.env.CORDN_SERVER ? fs.readdirSync(path.dirname(w.file)).map((f) => fs.readFileSync(path.join(path.dirname(w.file), f), 'latin1')).join('') : JSON.stringify([...w.server.tables()]);
  for (const s of ['Hello', 'Garden', 'Only for two']) assert.ok(!held.includes(s), 'the coordinator holds nothing readable: ' + s);
  assert.deepEqual([...new Set(w.relay.evs.filter((e) => e.pubkey !== w.coord).map((e) => e.kind))], [21059], 'relays see sealed envelopes only');
  // They can tell that someone uses private groups (answers to an invite check carry an address), not with whom.
  for (const p of [ann, bob, cat]) assert.ok(!JSON.stringify(w.relay.evs.filter((e) => e.pubkey !== p.owner && e.tags[0]?.[1] === w.coord)).includes(p.owner), 'nothing sent names its sender');

  // A cleared browser: messages sent after the backup come back too, and sending still works.
  const copy = await bob.backup();
  assert.ok(!copy.includes('Hello'));
  await bob.send(gid, 9, 'After the backup', []); await ann.sync();
  const again = w.person(memory(), bob.sk);
  assert.equal(await again.restore(copy), 1);
  assert.deepEqual(await again.says(gid), ['Hello from Bob', 'Hello Bob', 'Only for two', 'After the backup']);
  await again.send(gid, 9, 'Back again', []); await ann.sync();
  assert.equal((await ann.says(gid)).at(-1), 'Back again');
  await assert.rejects(ann.restore(copy), /another key/);
});

test('someone chosen too early waits and is let in once ready; a link lets people ask and an admin answers', { timeout: 90000 }, async (t) => {
  const w = await world(t), ann = w.person(), bob = w.person(), cat = w.person(), dan = w.person();
  await ann.turnOn();
  const r = await ann.create('Team', '', [bob.owner]);
  assert.deepEqual([r.why, r.late], ['', 1]);
  const g = async () => (await ann.home()).groups[0], n = { ...ann.pressed };
  assert.deepEqual([(await g()).wait, (await g()).n], [[bob.owner], 1]);
  await ann.door();
  assert.equal((await g()).n, 1, 'not ready yet, so still waiting');
  await bob.turnOn(); await ann.door();
  assert.deepEqual([(await g()).wait, (await g()).n], [[], 2], 'let in with no second press');
  await bob.check();
  await bob.answer((await bob.home()).invites[0].id, true);
  await bob.send(r.gid, 9, 'made it', []); await ann.sync();
  assert.deepEqual(await ann.says(r.gid), ['made it']);

  assert.match(ann.link(r.gid), /^https:\/\/cordn\.net\/chat\/cordn1[02-9ac-hj-np-z]+$/);
  for (const p of [cat, dan]) { await p.turnOn(); await p.knock(r.gid); }
  await ann.door();
  assert.deepEqual((await g()).asks.sort(), [cat.owner, dan.owner].sort());
  assert.equal((await g()).n, 2, 'asking does not let anyone in');
  await ann.invite(r.gid, [cat.owner]); await ann.unask(r.gid, dan.owner);
  await ann.door(); await ann.door();
  assert.deepEqual([(await g()).asks, (await g()).n], [[], 3], 'answered once, not asked about again');
  await bob.sync(); await bob.door();
  assert.deepEqual((await bob.home()).groups[0].asks, [], 'only an admin is asked');
  assert.deepEqual(ann.pressed, n, 'none of this needs the signer');
});

test('messages and an invite sent at the same moment, a lost answer, and a long catch-up', { timeout: 90000 }, async (t) => {
  const w = await world(t), ann = w.person(), bob = w.person(), cat = w.person();
  await Promise.all([ann, bob, cat].map((p) => p.turnOn()));
  const { gid } = await ann.create('Busy', '', [bob.owner]);
  await bob.check(); await bob.answer((await bob.home()).invites[0].id, true);
  await Promise.all([ann.invite(gid, [cat.owner]), bob.send(gid, 9, 'one', []), ann.send(gid, 9, 'two', []), bob.send(gid, 9, 'three', [])]);
  await ann.sync(); await bob.sync();
  assert.deepEqual((await ann.says(gid)).sort(), ['one', 'three', 'two']); assert.deepEqual(await ann.says(gid), await bob.says(gid));
  await cat.check(); await cat.answer((await cat.home()).invites[0].id, true);
  await bob.send(gid, 9, 'hi cat', []); await cat.sync(); assert.equal((await cat.says(gid)).at(-1), 'hi cat');
  // The coordinator took these, but this browser never heard so: nothing is lost or said twice.
  ann.lose.n = 1; await assert.rejects(ann.send(gid, 9, 'heard once', []), /lost/);
  await ann.sync(); await bob.sync();
  assert.equal((await ann.says(gid)).at(-1), 'heard once'); assert.deepEqual((await bob.says(gid)).filter((x) => x === 'heard once').length, 1);
  ann.lose.n = 2; await assert.rejects(ann.remove(gid, cat.owner), /lost/);
  await ann.sync(); await bob.sync(); await cat.sync();
  assert.equal((await ann.room(gid)).people.length, 2); assert.equal((await cat.room(gid)).g.on, 'gone');
  await ann.invite(gid, [cat.owner]); await cat.check(); await cat.answer((await cat.home()).invites[0].id, true);
  await bob.sync();
  // A hundred messages arrive in one go, in pieces.
  for (let i = 0; i < 110; i++) await bob.send(gid, 9, `n${i} ` + 'x'.repeat(900), []), process.env.CORDN_SERVER && await new Promise((ok) => setTimeout(ok, 300)); // it allows 500 requests a minute
  await cat.sync();
  const got = await cat.says(gid); assert.equal(got.filter((x) => /^n\d/.test(x)).length, 110); assert.equal((await cat.room(gid)).g.lost, false);
});

test('the node passes on sealed envelopes to its own coordinator and nothing else', async () => {
  const sk = generateSecretKey(), coord = 'a'.repeat(64), at = Math.floor(Date.now() / 1000);
  const ev = (o = {}) => finalizeEvent({ kind: 21059, created_at: at, tags: [['p', coord]], content: 'x', ...o }, sk);
  assert.equal(checkSealed(ev(), coord), '');
  assert.match(checkSealed(ev({ tags: [['p', 'b'.repeat(64)]] }), coord), /address/);
  assert.match(checkSealed(ev({ kind: 1 }), coord), /sealed/);
  assert.match(checkSealed(ev({ created_at: at - 9999 }), coord), /clock/);
  await assert.rejects(makeCordn({ cfg: { cordn: { key: '', relays: [] } } }).act('open', {}), /not set up/);
});

test('backups go to the node by themselves, and a new browser carries on from one', { timeout: 90000 }, async (t) => {
  const w = await world(t), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')), keep = makeKeep(dir, path.join(dir, 'none')), list = () => keep.act({ do: 'list' }).list;
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ann = w.person(), bob = w.person(memory(), undefined, keep);
  await Promise.all([ann.turnOn(), bob.turnOn()]);
  await bob.keep(); assert.equal(list().length, 0, 'nothing to keep yet');
  const { gid } = await ann.create('Garden', '', [bob.owner]);
  await bob.check(); await bob.answer((await bob.home()).invites[0].id, true);
  const before = { ...bob.pressed };
  await bob.keep(); await bob.keep();
  assert.equal(list().length, 1); assert.equal((await bob.home()).due, false); assert.ok((await bob.home()).auto > 0);
  const first = list()[0], text = keep.act({ do: 'get', id: first.id }).text;
  assert.ok(!/Garden/.test(text)); assert.ok(!text.includes((await bob.disk.get('auto')).raw), 'the key never leaves in the clear');
  await bob.send(gid, 9, 'Sent after the backup', []); await bob.keep();
  assert.equal(keep.act({ do: 'get', id: first.id }).text, text, 'ordinary messages wait for the hourly copy');
  await bob.disk.put({ auto: { ...(await bob.disk.get('auto')), at: 1 } }); await bob.keep();
  assert.notEqual(keep.act({ do: 'get', id: first.id }).text, text);
  assert.deepEqual(bob.pressed, before, 'no backup after the first needs the signer');

  const next = w.person(memory(), bob.sk, keep);
  await next.turnOn();
  assert.equal(await next.restore(keep.act({ do: 'get', id: first.id }).text, first.id), 1);
  await next.keep(); assert.equal(list().length, 1);
  assert.deepEqual(await next.says(gid), ['Sent after the backup']);
  await bob.disk.put({ due: 'x' }); await bob.keep();
  assert.equal((await bob.home()).moved, true); await assert.rejects(bob.send(gid, 9, 'twice', []), /another browser/);
  await next.send(gid, 9, 'From the new browser', []); await ann.sync(); assert.equal((await ann.says(gid)).at(-1), 'From the new browser');
  // and back again, once asked
  await bob.restore(keep.act({ do: 'get', id: first.id }).text, first.id); await bob.keep();
  assert.equal((await bob.home()).moved, false); await bob.send(gid, 9, 'Back', []); await ann.sync(); assert.equal((await ann.says(gid)).at(-1), 'Back');
  await next.moved(list()); assert.equal((await next.home()).moved, true);
});

test('the node keeps whole backups only, four browsers at most', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')), keep = makeKeep(dir, path.join(dir, 'none')), id = (n) => String(n).repeat(32), put = (o) => keep.act({ do: 'put', id: id(1), by: id(1), i: 0, of: 1, part: 'a', ...o });
  put({}); put({ of: 2, part: 'b' });
  assert.equal(keep.act({ do: 'get', id: id(1) }).text, 'a', 'half an upload changes nothing');
  assert.throws(() => put({ i: 0, by: id(2) }), /moved/); assert.throws(() => put({ i: 5, of: 9 }), /wrong order/);
  for (const bad of [{ id: '../../etc/x' }, { by: 'x' }, { of: 9999 }, { part: 'x'.repeat(100001) }, { part: '' }]) assert.throws(() => put(bad), /bad backup/);
  for (const n of [2, 3, 4, 5, 6]) put({ id: id(n) });
  assert.equal(keep.act({ do: 'list' }).list.length, 4);
  fs.rmSync(dir, { recursive: true });
});
