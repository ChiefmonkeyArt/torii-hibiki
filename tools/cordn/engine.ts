// Hibiki's private groups: one person, one browser, text only (ADR-0022).
// The encryption is MLS (ts-mls); the checks on every message are Cordn's own,
// in upstream/. The rules that keep a group from breaking are here:
//  - a new state is on the disk before anything made with it is sent;
//  - a change to the group counts only once it comes back in the group's own order;
//  - everything runs one at a time, across tabs too. GPL-3.0-or-later.
import {
  base64ToBytes, bytesToBase64, clientStateDecoder, clientStateEncoder, createGroup, encode, generateKeyPackageWithKey, keyPackageDecoder,
  keyPackageEncoder, makeKeyPackageRef, privateKeyPackageDecoder, privateKeyPackageEncoder, unsafeTestingAuthenticationService, type ClientState,
} from 'ts-mls';
import { bytesToHex } from '@noble/hashes/utils.js';
import { createAdminAuthorizationCallback, isGroupAdmin, listGroupMembers } from './upstream/admin.ts';
import { buildProofLeafExtensions, getUnconfirmedAccountPubkeys, requestAccountIdentityProof } from './upstream/proof.ts';
import { aadMatchesLeaf, createApplicationMessageBase64, decodeCordnMessageEvent, encodeAuthenticatedSender, processMessageBase64, ratchetTreeForEpoch, resolveLeafIdentity, type ChatCordnMessageEnvelope } from './upstream/messages.ts';
import { addMembersToGroup, createCordnMetadataCapabilities, createCredential, ensureLastResortKeyPackageExtension, getCordnCipherSuite, getCordnGroupMetadataExtension, joinGroupFromWelcome, makeCordnGroupMetadataExtension, parseConsumedPublishedKeyPackage, removeMemberFromGroup } from './upstream/mls.ts';
import { decryptGroupPayloadBase64, decryptGroupPayloadWithKeyBase64, deriveGroupPayloadKeyBase64, encryptGroupPayloadBase64 } from './upstream/seal.ts';
import { encodeGroupRef } from './upstream/groupref.ts';
import type { Disk } from './disk.ts';
import { makeLink, rand, Refused, type Call, type Signer } from './link.ts';

/** What lets others invite this person; the private half never leaves the browser. */
interface Card { ref: string; pub: string; priv: string; born: number; dies: number; live: boolean }
/** One line in a chat. kind -1 is a note about the group itself. */
interface Row { c: number; at: number; pk: string; id: string; kind: number; tags: string[][]; content: string; who?: string }
interface Welcome { target_pk: string; kp_ref: string; welcome_64: string; after?: number }
/** A change to the group that was sent and has not come back yet. */
interface Change { sealed: string; state: string; epoch: string; to: Omit<Welcome, 'after'>[] }
interface Group {
  gid: string; state: string; cursor: number; seen: number; made: number;
  on: 'yes' | 'gone' | 'stuck'; // gone: removed from it. stuck: this copy can no longer follow the group
  keys: [string, string][]; changes: Change[]; out: { sealed: string; ev: ChatCordnMessageEnvelope }[]; to: Welcome[];
  lost: number; behind: boolean;
  wait?: string[]; asks?: Knock[]; // chosen but not set up yet; and people who opened the invite link
}
interface Knock { pk: string; kp_ref: string; at: number }
/** Automatic backups (ADR-0023): one slot on the node and one key, made with one press. take: this browser has just restored it. */
interface Auto { id: string; by: string; raw: string; key: string; at: number; mark: string; take?: boolean }
interface Invite { ref: string; at: number; welcome: string; after: number; gid: string; name: string; about: string; people: string[]; by: string[] }

const DAY = 86400, LIFE = 60 * DAY, MOST = 50, KEEP = 5000;
const HEX = /^[0-9a-f]{64}$/;
const sec = () => Math.floor(Date.now() / 1000), dec = new TextDecoder();
const state = (s: string): ClientState => { const d = clientStateDecoder(base64ToBytes(s), 0); if (!d) throw new Error('a saved group does not open'); return d[0]; };
const save = (s: ClientState) => bytesToBase64(encode(clientStateEncoder, s));
const epoch = (s: ClientState) => s.groupContext.epoch.toString();
const members = (s: ClientState) => [...new Set(listGroupMembers(s).map((m) => m.stablePubkey))];
const mlsContext = async () => ({ cipherSuite: await getCordnCipherSuite(), authService: unsafeTestingAuthenticationService });

export function makeEngine(x: { owner: string; coord: string; relays?: string[]; signer(): Promise<Signer>; call: Call; disk: Disk }) {
  const ask = makeLink(x), me = x.owner, disk = x.disk;
  let tail: Promise<unknown> = Promise.resolve();
  const lock = <T>(f: () => Promise<T>): Promise<T> => {
    const run = tail.then(() => (globalThis.navigator?.locks ? navigator.locks.request('hibiki-private-' + me, f) : f())) as Promise<T>;
    tail = run.catch(() => {});
    return run;
  };
  const cards = async () => (await disk.get<Card[]>('cards')) || [];
  const invites = async () => (await disk.get<Invite[]>('invites')) || [];
  const rows = async (gid: string) => (await disk.get<Row[]>('m/' + gid)) || [];
  const group = async (gid: string) => { const g = await disk.get<Group>('g/' + gid); if (!g) throw new Error('that group is not in this browser'); return g; };
  const groups = async () => Promise.all((await disk.keys()).filter((k) => k.startsWith('g/')).map((k) => disk.get<Group>(k) as Promise<Group>));
  const fresh = (gid: string, s: ClientState, cursor: number): Group => ({ gid, state: save(s), cursor, seen: sec(), made: sec(), on: 'yes', keys: [], changes: [], out: [], to: [], lost: 0, behind: false });

  /** The card others use to invite this person. Made once, renewed after a month: two signatures each time. */
  async function card(press: boolean) {
    let list = (await cards()).filter((c) => c.dies > sec()), c = list[list.length - 1];
    if (!press && !c) return false;
    if (!c || c.born + LIFE / 2 < sec()) {
      const cipherSuite = await getCordnCipherSuite(), keys = await cipherSuite.signature.keygen(), t = sec();
      const proof = await requestAccountIdentityProof(await x.signer(), me, keys.publicKey);
      const k = await generateKeyPackageWithKey({
        credential: createCredential(me), cipherSuite, capabilities: createCordnMetadataCapabilities(), signatureKeyPair: keys,
        lifetime: { notBefore: BigInt(t - 3600), notAfter: BigInt(t + LIFE) }, extensions: ensureLastResortKeyPackageExtension([]), leafNodeExtensions: buildProofLeafExtensions(proof, []),
      });
      c = { ref: bytesToHex(await makeKeyPackageRef(k.publicPackage, cipherSuite.hash)), pub: bytesToBase64(encode(keyPackageEncoder, k.publicPackage)), priv: bytesToBase64(encode(privateKeyPackageEncoder, k.privatePackage)), born: t, dies: t + LIFE, live: false };
      list = [...list, c];
      await disk.put({ cards: list, due: rand() });
    }
    if (!c.live) { await ask('kp_publish', { kp_ref: c.ref, kp_64: c.pub }, true); c.live = true; await disk.put({ cards: list }); }
    return true;
  }
  const packs = (c: Card) => ({ keyPackage: keyPackageDecoder(base64ToBytes(c.pub), 0)![0], privateKeyPackage: privateKeyPackageDecoder(base64ToBytes(c.priv), 0)![0] });

  /** Applies messages in the group's order and saves once. Returns the sealed bytes of our own changes that took effect. */
  async function ingest(g: Group, list: { cursor: number; msg_64: string; at: number }[]) {
    const said = await rows(g.gid), ids = new Set(said.map((r) => r.id)), applied = new Set<string>();
    let s = state(g.state), due = false;
    const add = (r: Row) => { if (!ids.has(r.id)) { ids.add(r.id); said.push(r); } };
    const stamp = (at: number) => (at > 1e11 ? Math.floor(at / 1000) : at);
    async function move(next: ClientState, m: { cursor: number; at: number }, by: string) {
      g.keys = [...g.keys.filter((k) => k[0] !== epoch(s)), [epoch(s), await deriveGroupPayloadKeyBase64(s)] as [string, string]].slice(-4);
      const a = members(s), b = members(next), n0 = getCordnGroupMetadataExtension(s)?.name, n1 = getCordnGroupMetadataExtension(next)?.name;
      const note = (t: string, who: string, i: string) => add({ c: m.cursor, at: stamp(m.at), pk: by, id: `${m.cursor}:${t}:${i}`, kind: -1, tags: [], content: t, who });
      for (const p of b) if (!a.includes(p)) note('joined', p, p);
      for (const p of a) if (!b.includes(p)) note('removed', p, p);
      if (n0 !== n1) note('named', n1 || '', 'n');
      s = next; g.changes = []; g.lost = 0;
    }
    for (const m of list) {
      if (m.cursor <= g.cursor) continue;
      if (g.on !== 'yes') break;
      g.cursor = m.cursor;
      const own = g.changes.find((c) => c.sealed === m.msg_64), sent = g.out.find((o) => o.sealed === m.msg_64);
      if (own) {
        if (own.epoch !== epoch(s)) continue;
        g.to.push(...own.to.map((w) => ({ ...w, after: m.cursor })));
        await move(state(own.state), m, me); applied.add(own.sealed); due = true;
        continue;
      }
      if (sent) { g.out = g.out.filter((o) => o !== sent); add({ c: m.cursor, at: stamp(m.at), pk: me, id: sent.ev.id, kind: sent.ev.kind, tags: sent.ev.tags, content: sent.ev.content }); continue; }
      let body: string | null, old = false;
      try { body = (await decryptGroupPayloadBase64({ state: s, encryptedBase64: m.msg_64 })).opaqueMessageBase64; } catch {
        body = null; old = true;
        for (const k of g.keys) if ((body = decryptGroupPayloadWithKeyBase64(k[1], m.msg_64))) break;
      }
      if (!body) { g.lost++; continue; }
      let by = '', mine = false;
      const allowed = createAdminAuthorizationCallback({ state: s, metadata: getCordnGroupMetadataExtension(s) });
      try {
        const { processed: p, epoch: at } = await processMessageBase64({ state: s, opaqueMessageBase64: body, callback: (i) => {
          if (i.kind === 'commit') {
            by = listGroupMembers(s).find((l) => l.leafIndex === i.senderLeafIndex)?.stablePubkey || '';
            // Our own change, made with a newer copy of this group than the one here.
            if (by === me) { mine = true; throw new Error('newer copy'); }
          }
          return allowed(i);
        } });
        if (p.kind === 'applicationMessage') {
          const who = aadMatchesLeaf(p.aad, resolveLeafIdentity(ratchetTreeForEpoch(p.newState, at), p.senderLeafIndex));
          s = p.newState; if (!old) g.lost = 0;
          const ev = decodeCordnMessageEvent(p.message);
          if (who && ev.pubkey === who && Number.isInteger(ev.kind) && typeof ev.content === 'string' && ev.content.length <= 20000 && Array.isArray(ev.tags) && ev.tags.every((t) => Array.isArray(t) && t.every((v) => typeof v === 'string')))
            add({ c: m.cursor, at: stamp(m.at), pk: who, id: ev.id, kind: ev.kind, tags: ev.tags, content: ev.content });
        } else if (p.kind === 'newState' && p.actionTaken !== 'reject') {
          if (p.newState.groupActiveState?.kind === 'removedFromGroup') { g.on = 'gone'; add({ c: m.cursor, at: stamp(m.at), pk: by, id: m.cursor + ':gone', kind: -1, tags: [], content: 'removed', who: me }); }
          else if (by) await move(p.newState, m, by);
          else s = p.newState; // a proposal waiting for its change
        }
      } catch { if (mine) g.on = 'stuck'; } // refused or damaged: the group's own order moves on without it
    }
    g.behind = false; g.state = save(s);
    await disk.put({ ['g/' + g.gid]: g, ['m/' + g.gid]: said.slice(-KEEP), ...(due ? { due: rand() } : {}) });
    return applied;
  }

  /** Reads everything new, then hands out welcomes still waiting. Callers hold the lock. */
  async function pull(only?: string) {
    const applied = new Set<string>(), want = (await groups()).filter((g) => g.on === 'yes' && (!only || g.gid === only));
    let list = want.map((g) => g.gid);
    while (list.length) {
      const at = await Promise.all(list.map(group));
      const r = await ask('msg_fetch_many', { groups: at.map((g) => (g.cursor ? { gid: g.gid, after: g.cursor } : { gid: g.gid })), limit: 100 });
      const got = new Map<string, any[]>(list.map((gid) => [gid, []]));
      for (const m of r.messages) got.get(m.gid)?.push(m);
      for (const g of at) { const l = got.get(g.gid)!; if (l.length || g.behind) for (const a of await ingest(g, l.sort((a, b) => a.cursor - b.cursor))) applied.add(a); }
      if (!r.next || !r.messages.length) break;
    }
    for (const gid of want.map((g) => g.gid)) {
      const g = await group(gid);
      while (g.to.length) { await ask('welcome_store', g.to[0]); g.to.shift(); await disk.put({ ['g/' + gid]: g }); }
    }
    pulled = Date.now();
    return applied;
  }
  let pulled = 0;
  let pulling: Promise<unknown> | null = null;
  const sync = (gid?: string) => pulling || (pulling = lock(() => pull(gid)).finally(() => { pulling = null; }));

  /** Changes who is in the group. If someone else's change came first, it is made again on top of theirs. */
  async function change(gid: string, make: (s: ClientState) => Promise<{ commit: string; next: ClientState; to?: Omit<Welcome, 'after'>[] }>) {
    for (let i = 0; i < 3; i++) {
      await pull(gid);
      const g = await group(gid), s = state(g.state);
      await live(g);
      if (!isGroupAdmin({ metadata: getCordnGroupMetadataExtension(s), stablePubkey: me })) throw new Error('only an admin of this group can do that');
      const c = await make(s), sealed = (await encryptGroupPayloadBase64({ state: s, opaqueMessageBase64: c.commit })).encryptedBase64;
      g.changes = [...g.changes, { sealed, state: save(c.next), epoch: epoch(s), to: c.to || [] }].slice(-3);
      await disk.put({ ['g/' + gid]: g });
      try { await ask('msg_post', { gid, msg_64: sealed }); } catch (e) {
        if (e instanceof Refused) { g.changes = g.changes.filter((y) => y.sealed !== sealed); await disk.put({ ['g/' + gid]: g }); }
        throw e;
      }
      if ((await pull(gid)).has(sealed)) return;
    }
    throw new Error('someone else is changing this group. Try again in a moment');
  }
  async function live(g: Group) { if (await disk.get('moved')) throw new Error('these chats moved to another browser'); if (g.on !== 'yes') throw new Error(g.on === 'gone' ? 'you are no longer in this group' : 'this copy of the group is out of date. Ask an admin to remove you and invite you again'); }

  async function invite(gid: string, pks: string[]) {
    const here = members(state((await group(gid)).state)), want = [...new Set(pks)].filter((p) => !here.includes(p));
    if (here.length + want.length > MOST) throw new Error(`a private group holds up to ${MOST} people for now`);
    if (!want.length) return 0;
    const late: string[] = [], got: { pk: string; ref: string; kp: Awaited<ReturnType<typeof parseConsumedPublishedKeyPackage>> }[] = [];
    for (const pk of want) {
      const k = (await ask('kp_take', { id: pk })).keyPackage;
      if (!k || k.pk !== pk) { late.push(pk); continue; }
      got.push({ pk, ref: k.kp_ref, kp: await parseConsumedPublishedKeyPackage({ stablePubkey: pk, publicationEvent: k.event }) });
    }
    if (got.length) await change(gid, async (s) => {
      const r = await addMembersToGroup({ state: s, memberKeyPackages: got.map((g) => g.kp) });
      return { commit: r.commitMessageBase64, next: r.newState, to: got.map((g) => ({ target_pk: g.pk, kp_ref: g.ref, welcome_64: r.welcomeBase64 })) };
    });
    const g = await group(gid);
    g.wait = [...new Set([...(g.wait || []), ...late])].filter((p) => !got.some((y) => y.pk === p));
    await disk.put({ ['g/' + gid]: g, due: rand() });
    return late.length;
  }
  const runs = (g: Group) => g.on === 'yes' && isGroupAdmin({ metadata: getCordnGroupMetadataExtension(state(g.state)), stablePubkey: me });
  /** Forgets a request to join: the coordinator is told the next time it is asked. */
  async function heard(g: Group, pks: string[]) {
    const gone = (g.asks || []).filter((a) => pks.includes(a.pk));
    g.asks = (g.asks || []).filter((a) => !pks.includes(a.pk));
    await disk.put({ ['g/' + g.gid]: g, ...(gone.length ? { heard: [...((await disk.get<unknown[]>('heard')) || []), ...gone.map((a) => ({ gid: g.gid, pk: a.pk, at: a.at }))].slice(-500) } : {}) });
  }
  /** Who asks to join, and who of the people already chosen can be let in now. No signer needed. */
  async function door() {
    const mine = (await groups()).filter(runs).slice(0, 500);
    if (!mine.length) return;
    const told = ((await disk.get<{ gid: string }[]>('heard')) || []), consumed = told.filter((a) => mine.some((g) => g.gid === a.gid));
    const { requests } = await ask('join_request_take_many', { groups: mine.map((g) => ({ gid: g.gid })), ...(consumed.length ? { consumed } : {}) });
    if (told.length) await disk.put({ heard: undefined });
    for (const { gid } of mine) {
      let g = await group(gid);
      const here = members(state(g.state));
      g.asks = (requests as (Knock & { gid: string })[]).filter((r) => r.gid === gid && HEX.test(r.pk)).slice(0, MOST).map((r) => ({ pk: r.pk, kp_ref: r.kp_ref, at: r.at }));
      await disk.put({ ['g/' + gid]: g });
      await heard(g, here);
      const wait = (g.wait || []).filter((p) => !here.includes(p)), can = wait.length ? await ready(wait) : [];
      if (can.length) { await invite(gid, can); g = await group(gid); await heard(g, can); }
    }
  }
  async function ready(pks: string[]) { const out = new Set<string>(); for (let i = 0; i < pks.length; i += 200) { let q: any = { search: pks.slice(i, i + 200), limit: 500 }; while (q) { const r = await ask('kp_list', q); for (const k of r.keyPackages) out.add(k.pk); q = r.next; } } return pks.filter((p) => out.has(p)); }

  const REPLY = (r: Row) => (r.kind === 1111 ? r.tags.find((t) => t[0] === 'e')?.[1] : r.tags.find((t) => t[0] === 'q')?.[1]) || '';
  /** What a person sees: edits, deletions and likes folded into the messages they belong to. */
  function shown(list: Row[]) {
    const out = new Map<string, any>();
    for (const r of list) {
      const t = out.get(r.tags.find((y) => y[0] === 'e')?.[1] || '');
      if (r.kind === -1) out.set(r.id, { id: r.id, pubkey: r.pk, created_at: r.at, note: r.content, who: r.who });
      else if (r.kind === 9 || r.kind === 1111) out.set(r.id, { id: r.id, pubkey: r.pk, created_at: r.at, kind: r.kind, content: r.content, re: REPLY(r), rx: [], media: [], links: [] });
      else if (r.kind === 1010) { if (t && t.pubkey === r.pk && r.content.trim()) t.content = r.content; }
      else if (r.kind === 5) { if (t && t.pubkey === r.pk) out.delete(t.id); }
      else if (r.kind === 7) {
        const k = !r.content.trim() || r.content === '+' ? '\u2665' : Array.from(r.content.trim()).slice(0, 24).join('');
        if (!t?.rx) continue;
        const o = t.rx.find((v: any) => v[0] === k) || (t.rx.push([k, 0, false, []]), t.rx[t.rx.length - 1]);
        if (!o[3].includes(r.pk)) { o[3].push(r.pk); o[1]++; if (r.pk === me) o[2] = true; }
      } else out.set(r.id, { id: r.id, pubkey: r.pk, created_at: r.at, kind: r.kind, content: '', rx: [], media: [], links: [], odd: true });
    }
    return [...out.values()];
  }
  async function view(g: Group) {
    const s = state(g.state), d = getCordnGroupMetadataExtension(s), list = shown(await rows(g.gid)), said = list.filter((i) => !i.note), last = said[said.length - 1];
    return { k: 'p/' + g.gid, id: g.gid, priv: true, mine: true, name: d?.name || 'Private group', about: d?.description || '', n: members(s).length, on: g.on,
      admin: g.on === 'yes' && isGroupAdmin({ metadata: d, stablePubkey: me }), un: said.filter((i) => i.pubkey !== me && i.created_at > g.seen).length, lost: g.lost > 0 && g.on === 'yes', wait: (g.wait || []).filter((p) => !members(s).includes(p)), asks: (g.asks || []).map((a) => a.pk),
      last: last ? { at: last.created_at, pk: last.pubkey, text: last.content.slice(0, 120) || 'A message Hibiki cannot show yet' } : { at: g.made, pk: '', text: 'Private group' } };
  }

  async function home() {
    const gs = await groups();
    return { ready: (await cards()).some((c) => c.live && c.dies > sec()), due: !!(await disk.get('due')) && gs.length > 0, auto: (await auto())?.at ?? -1, moved: !!(await disk.get('moved')),
      groups: await Promise.all(gs.map(view)), invites: (await invites()).map(({ ref, at, name, about, people, by }) => ({ id: ref + at, at, name, about, people, by })) };
  }
  async function check() {
    if (!(await card(false))) return;
    const acks = (await disk.get<{ kp_ref: string; at: number }[]>('acks')) || [], mine = await cards(), had = await invites(), gs = await groups(), done: typeof acks = [], list: Invite[] = [];
    const r = await ask('welcome_take', acks.length ? { consumed: acks.slice(0, 500), limit: 20 } : { limit: 20 }, true);
    for (const w of r.welcomes) {
      if (acks.some((a) => a.kp_ref === w.kp_ref && a.at === w.at)) continue;
      const c = mine.find((y) => y.ref === w.kp_ref), before = had.find((y) => y.ref === w.kp_ref && y.at === w.at);
      if (before) { list.push(before); continue; }
      if (!c) continue; // for another browser of yours
      try {
        const s = await joinGroupFromWelcome({ welcomeBase64: w.welcome_64, ...packs(c) }), gid = dec.decode(s.groupContext.groupId), d = getCordnGroupMetadataExtension(s);
        if (gs.some((g) => g.gid === gid && g.on === 'yes')) { done.push({ kp_ref: w.kp_ref, at: w.at }); continue; }
        list.push({ ref: w.kp_ref, at: w.at, welcome: w.welcome_64, after: w.after || 0, gid, name: d?.name || 'Private group', about: d?.description || '', people: members(s), by: d?.adminPubkeys || [] });
      } catch { done.push({ kp_ref: w.kp_ref, at: w.at }); }
    }
    await disk.put({ invites: list, acks: done });
  }
  async function answer(id: string, yes: boolean) {
    const list = await invites(), i = list.find((y) => y.ref + y.at === id), acks = (await disk.get<any[]>('acks')) || [];
    if (!i) throw new Error('that invite is gone');
    const done = { invites: list.filter((y) => y !== i), acks: [...acks, { kp_ref: i.ref, at: i.at }] };
    if (!yes) { await disk.put(done); return ''; }
    const c = (await cards()).find((y) => y.ref === i.ref);
    if (!c) throw new Error('that invite is for another browser');
    const s = await joinGroupFromWelcome({ welcomeBase64: i.welcome, ...packs(c) });
    await disk.put({ ...done, ['g/' + i.gid]: fresh(i.gid, s, i.after), due: rand() });
    await pull(i.gid).catch(() => {});
    return i.gid;
  }

  async function send(gid: string, kind: number, content: string, tags: string[][]) {
    let g = await group(gid);
    // After a backup is put back, catch up first: an old copy must never write over its own newer messages.
    // The same when this page has been asleep, so nobody who has just joined misses it.
    if (g.behind || Date.now() - pulled > 20000) { await pull(gid); g = await group(gid); if (g.behind) throw new Error('still catching up with this group'); }
    await live(g);
    const s = state(g.state), r = await createApplicationMessageBase64({ state: s, event: { pubkey: me, kind, content, tags, created_at: sec() }, authenticatedData: encodeAuthenticatedSender(me) });
    const sealed = (await encryptGroupPayloadBase64({ state: s, opaqueMessageBase64: r.opaqueMessageBase64 })).encryptedBase64;
    g.state = save(r.newState); g.out = [...g.out, { sealed, ev: r.event }].slice(-50);
    await disk.put({ ['g/' + gid]: g });
    await ask('msg_post', { gid, msg_64: sealed });
    await pull(gid).catch(() => {});
  }

  // A backup is everything here, locked with a key that only the owner's signer can open.
  const aes = (raw: string, use: KeyUsage) => crypto.subtle.importKey('raw', base64ToBytes(raw) as BufferSource, 'AES-GCM', false, [use]);
  const pipe = async (b: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s)).arrayBuffer());
  const auto = () => disk.get<Auto>('auto');
  /** The key and the slot, made once. One press; no backup after it needs the signer. */
  async function arm() {
    let a = await auto();
    if (!a) { const raw = bytesToBase64(crypto.getRandomValues(new Uint8Array(32))); a = { id: rand(), by: rand(), raw, key: await (await x.signer()).nip44.encrypt(me, raw), at: 0, mark: '' }; await disk.put({ auto: a }); }
    return a;
  }
  async function pack(a: Auto) {
    const all: Record<string, unknown> = {}, iv = crypto.getRandomValues(new Uint8Array(12));
    for (const k of await disk.keys()) if (/^(g\/|m\/|cards$)/.test(k)) all[k] = await disk.get(k);
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(a.raw, 'encrypt'), (await pipe(new TextEncoder().encode(JSON.stringify(all)), new CompressionStream('gzip'))) as BufferSource));
    return JSON.stringify({ hibiki: 'private groups', v: 2, pk: me, at: sec(), key: a.key, iv: bytesToBase64(iv), data: bytesToBase64(data) });
  }
  /** Sends a copy to the node: at once when the people or keys changed, hourly for new messages. */
  async function keep() {
    const s = await lock(async () => {
      const a = await auto(), gs = await groups(), due = await disk.get('due'), mark = gs.map((g) => g.gid + g.cursor).join();
      if (!a || await disk.get('moved') || !(gs.length || a.at) || !(due || a.take || (mark !== a.mark && a.at < sec() - 3600))) return null;
      return { a, due, mark, text: await pack(a) };
    });
    if (!s) return;
    const of = Math.ceil(s.text.length / 100000);
    try { for (let i = 0; i < of; i++) await x.call('cordn/keep', { do: 'put', id: s.a.id, by: s.a.by, take: s.a.take, i, of, part: s.text.slice(i * 100000, (i + 1) * 100000) }); } catch (e) { if ((e as any).status === 409) return disk.put({ moved: true }); throw e; }
    await lock(async () => disk.put({ auto: { ...s.a, at: sec(), mark: s.mark, take: undefined }, ...((await disk.get('due')) === s.due ? { due: undefined } : {}) }));
  }
  /** Another browser has put this one's backup back and carries on from there. */
  async function moved(list: { id: string; by: string }[]) { const a = await auto(); if (a && !a.take && list.some((h) => h.id === a.id && h.by !== a.by)) await disk.put({ moved: true }); }
  async function restore(text: string, slot = '') {
    let f: any; try { f = JSON.parse(text); } catch { /* said below */ }
    if (f?.hibiki !== 'private groups' || ![1, 2].includes(f.v)) throw new Error('that is not a Hibiki backup');
    if (f.pk !== me) throw new Error('that backup belongs to another key');
    const raw = await (await x.signer()).nip44.decrypt(me, f.key);
    const body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(f.iv) as BufferSource }, await aes(raw, 'decrypt'), base64ToBytes(f.data) as BufferSource));
    const all = JSON.parse(dec.decode(f.v === 2 ? await pipe(body, new DecompressionStream('gzip')) : body)), again = !!(await disk.get('moved'));
    const have = await cards(), put: Record<string, unknown> = { cards: [...(all.cards || []).filter((c: Card) => !have.some((h) => h.ref === c.ref)), ...have], moved: undefined, due: rand() };
    let n = 0;
    for (const k of Object.keys(all)) if (k.startsWith('g/') && (again || (await disk.get<Group>(k))?.on !== 'yes')) { n++; put[k] = { ...all[k], behind: true }; put['m' + k.slice(1)] = all['m' + k.slice(1)]; }
    if (slot || !(await auto())) put.auto = { id: slot || rand(), by: rand(), raw, key: f.key, at: 0, mark: '', take: true } satisfies Auto;
    else if (again) put.auto = { ...(await auto())!, take: true };
    await disk.put(put);
    await pull().catch(() => {});
    return n;
  }

  return {
    home, sync,
    // A signer that will not lock the backup key does not stop this; the page asks again.
    turnOn: () => lock(async () => { await card(true); await arm().catch(() => {}); }),
    arm: () => lock(arm), keep, moved,
    check: () => lock(check),
    answer: (id: string, yes: boolean) => lock(() => answer(id, yes)),
    /** Who of these has turned on private groups. Asked with a throwaway key. */
    ready,
    create: (name: string, about: string, pks: string[]) => lock(async () => {
      if (!(await card(true))) throw new Error('turn on private groups first');
      const c = (await cards()).slice(-1)[0], gid = crypto.randomUUID();
      const s = await createGroup({ context: await mlsContext(), groupId: new TextEncoder().encode(gid), ...packs(c), extensions: [makeCordnGroupMetadataExtension({ name, description: about || undefined, adminPubkeys: [me] })] });
      await disk.put({ ['g/' + gid]: fresh(gid, s, 0), due: rand() });
      let why = '', late = 0; try { late = (await invite(gid, pks)) || 0; } catch (e) { why = (e as Error).message; }
      return { gid, why, late };
    }),
    invite: (gid: string, pks: string[]) => lock(async () => { const late = await invite(gid, pks); await heard(await group(gid), pks); return late; }),
    door: () => lock(door),
    /** Takes someone off the list: chosen but not here yet, or asking to join. */
    unask: (gid: string, pk: string) => lock(async () => { const g = await group(gid); g.wait = (g.wait || []).filter((p) => p !== pk); await heard(g, [pk]); }),
    /** A link that lets someone ask to join. It opens nothing by itself: an admin still says yes. */
    link: (gid: string) => 'https://cordn.net/chat/' + encodeGroupRef({ gid, coordinatorPubkey: x.coord, relays: x.relays || [] }),
    remove: (gid: string, pk: string) => lock(() => change(gid, async (s) => {
      const l = listGroupMembers(s).find((m) => m.stablePubkey === pk);
      if (!l || pk === me) throw new Error('that person is not in this group');
      const r = await removeMemberFromGroup({ state: s, removedLeafIndex: l.leafIndex });
      return { commit: r.commitMessageBase64, next: r.newState };
    })),
    forget: (gid: string) => lock(() => disk.put({ ['g/' + gid]: undefined, ['m/' + gid]: undefined })),
    send: (gid: string, kind: number, content: string, tags: string[][]) => lock(() => send(gid, kind, content, tags)),
    async room(gid: string, n = 80, see = false) {
      const g = await group(gid), s = state(g.state), list = shown(await rows(gid)), d = getCordnGroupMetadataExtension(s);
      if (see && !pulling) await lock(async () => { const y = await group(gid); y.seen = sec(); await disk.put({ ['g/' + gid]: y }); });
      return { g: await view(g), items: list.slice(-n), more: list.length > n, people: members(s), admins: d?.adminPubkeys || [], unsure: [...getUnconfirmedAccountPubkeys(s)] };
    },
    backup: () => lock(async () => pack(await arm())),
    restore: (text: string, slot?: string) => lock(() => restore(text, slot)),
  };
}
export type Engine = ReturnType<typeof makeEngine>;
