// groups.ts — public groups on Nostr group servers (NIP-29, ADR-0021). Group
// posts are read from their own server and kept in memory only; the file holds
// the servers and groups the owner chose. Nothing here holds a key: every post,
// join and sign-in to a server is signed in the browser. GPL-3.0-or-later.
import fs from 'node:fs';
import { RelayPool } from 'applesauce-relay';
import { nip19 } from 'nostr-tools';
import { verifyEvent } from 'nostr-tools/pure';
import { lastValueFrom, tap, ignoreElements, defaultIfEmpty } from 'rxjs';
import { extract, tag } from './nostr.ts';
import { relayOk } from './nwc.ts';
import { FetchError } from './safefetch.ts';
import type { Config, Feed, Filter, Ingest, Log, NostrEvent, Signer, Store } from './types.ts';

/** Servers looked at from the start: each listed real public groups when this was built. relay.highlighter.com is left out: many of its groups are adult. */
export const SERVERS = ['wss://spatia-arcana.com', 'wss://pyramid.fiatjaf.com', 'wss://basspistol.org', 'wss://groups.hzrd149.com', 'wss://relay29.notoshi.win'];
const CHAT = [9, 11, 20, 21, 22]; // messages, threads, and photo and video posts
const SIGNED = new Set([7, 9, 9002, 9007, 9021, 9022]);
const WEEK = 7 * 86400, MAX = 400;
// The owner signs in from the page, so never wait here for a sign-in to happen by itself.
const NOWAIT = { authRetries: 0, authTimeout: 1 };
const now = () => Math.floor(Date.now() / 1000);

interface Meta { k: string; r: string; id: string; name: string; about: string; pic: string; priv: boolean; closed: boolean; at: number; n: number; w: number; fol: string[]; in: boolean; admins: string[]; people: string[] }
interface Saved { r: string; id: string; name: string; pic: string; seen: number }
interface Disk { servers: string[]; saved: Record<string, Saved>; left: string[] }
interface Room { evs: Map<string, NostrEvent>; rx: Map<string, NostrEvent>; need: string; end: () => void; at: number; ready: Promise<void>; old: boolean }
interface Deps { file: string; cfg: Config; store: Store; ingest: Ingest; signer: Signer; feed: Feed; log?: Log; ok?: (u: string) => boolean; servers?: string[] }

/** A server address in one form, so one group has one name here. */
export function plainRelay(u: string) {
  try { const x = new URL(/^wss?:\/\//.test(u) ? u : 'wss://' + u); return `${x.protocol}//${x.host}${x.pathname.replace(/\/+$/, '')}`.toLowerCase(); } catch { return ''; }
}
const keyOf = (r: string, id: string) => r.replace(/^wss?:\/\//, '') + "'" + id;
/** Reads an invite: a group address (naddr), server'group, or a link that has one in it, each with or without ?invite=code. */
export function parseInvite(s: string): { r: string; id: string; code: string } | null {
  const text = String(s || '').trim().slice(0, 2000), code = /[?&](?:invite|code)=([^&#\s]{1,200})/.exec(text)?.[1] || '';
  let r = '', id = '';
  const a = /naddr1[02-9ac-hj-np-z]+/.exec(text);
  if (a) {
    try { const d = nip19.decode(a[0]); if (d.type === 'naddr' && d.data.kind === 39000) { r = d.data.relays?.[0] || ''; id = d.data.identifier; } } catch { /* not an address */ }
  } else {
    const m = /((?:wss:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:\/[\w./-]*)?)'([\w-]{1,128})/i.exec(text);
    if (m) { r = m[1]; id = m[2]; }
  }
  r = r && plainRelay(r);
  let c = code; try { c = decodeURIComponent(code); } catch { /* keep as written */ }
  return r && id ? { r, id, code: c } : null;
}
/** A server's refusal in plain words. */
export function refusal(m: string) {
  const s = String(m || '').replace(/^[a-z-]+:\s*/, '').slice(0, 200);
  if (/rate/i.test(m)) return 'This group\u2019s server asks you to slow down. Try again in a minute.';
  return s ? `This group\u2019s server said: ${s}` : 'This group\u2019s server refused that.';
}

export function makeGroups({ file, cfg, store, ingest, signer, feed, log = () => {}, ok = relayOk, servers = SERVERS }: Deps) {
  const pool = new RelayPool();
  let disk: Disk = { servers: [], saved: {}, left: [] };
  try { disk = { ...disk, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first use */ }
  const save = () => { fs.writeFileSync(file + '.new', JSON.stringify(disk), { mode: 0o600 }); fs.renameSync(file + '.new', file); };
  const dir = new Map<string, Meta>(), state = new Map<string, { n: number; why: string }>(), rooms = new Map<string, Room>();
  const tails = new Map<string, NostrEvent[]>();
  let dirAt = 0, tailAt = 0, listed = false, reading: Promise<void> | null = null, tailing: Promise<void> | null = null;
  const all = () => [...new Set([...servers, ...disk.servers])];
  const muted = (pk: string) => ingest.graph.mutes.has(pk);
  // A sign-in to a server lasts as long as the connection, so it is kept open for half an hour.
  const at = (r: string) => { const x = pool.relay(r); x.keepAlive = 30 * 60000; return x; };
  const authNeeded = (e: any) => e?.name === 'AuthRequiredError' || /^(auth-required|restricted)/.test(e?.reason || e?.message || '');
  const good = (e: NostrEvent) => { const { id, pubkey, created_at, kind, tags, content, sig } = e; try { return verifyEvent({ id, pubkey, created_at, kind, tags, content, sig }); } catch { return false; } };

  /** Everything a server has for `filters`; what arrived before a failure still counts. */
  async function read(r: string, filters: Filter[], ms = 6000) {
    const evs: NostrEvent[] = [];
    try { await lastValueFrom(at(r).request(filters, { timeout: ms, reconnect: 0, ...NOWAIT }).pipe(tap((e) => { evs.push(e as NostrEvent); }), ignoreElements(), defaultIfEmpty(null))); }
    catch (e) { if (!evs.length) throw e; }
    return evs;
  }

  // ---- the directory ----
  const has = (e: NostrEvent, name: string) => e.tags.some((t) => t[0] === name);
  const pks = (e?: NostrEvent) => (e ? [...new Set(e.tags.filter((t) => t[0] === 'p' && /^[0-9a-f]{64}$/.test(t[1] || '')).map((t) => t[1]))] : []);
  /** Turns a server's group records into entries; the newest record of each group wins. */
  function take(r: string, evs: NostrEvent[]) {
    const by = new Map<string, NostrEvent>();
    for (const e of evs) { const k = e.kind + ':' + (tag(e, 'd') || ''); if (!(by.get(k)?.created_at! >= e.created_at)) by.set(k, e); }
    let n = 0;
    for (const e of by.values()) {
      const id = tag(e, 'd') || '';
      if (e.kind !== 39000 || !id || id.length > 128) continue;
      const k = keyOf(r, id), people = pks(by.get('39002:' + id)), text = (v: string | undefined, max: number) => (v || '').normalize('NFKC').replace(/[\u2066-\u2069\u202a-\u202e]/g, '').trim().slice(0, max);
      const mine = people.includes(cfg.owner);
      if (has(e, 'hidden') && !mine && !disk.saved[k]) continue;
      const pic = tag(e, 'picture') || '';
      dir.set(k, { k, r, id, name: text(tag(e, 'name'), 80), about: text(tag(e, 'about'), 400), pic: /^https:\/\//.test(pic) ? pic : '', priv: has(e, 'private'), closed: has(e, 'closed'), at: e.created_at,
        n: people.length, w: dir.get(k)?.w || 0, fol: people.filter((p) => ingest.graph.follows.has(p)), in: mine, admins: pks(by.get('39001:' + id)), people });
      if (disk.saved[k]) Object.assign(disk.saved[k], { name: dir.get(k)!.name, pic: dir.get(k)!.pic });
      n++;
    }
    return n;
  }
  async function server(r: string) {
    try {
      const evs = await read(r, [{ kinds: [39000, 39001, 39002], limit: 1500 }]);
      const ids = new Set(evs.filter((e) => e.kind === 39000).map((e) => keyOf(r, tag(e, 'd') || '')));
      for (const [k, g] of dir) if (g.r === r && !ids.has(k) && !disk.saved[k]) dir.delete(k);
      state.set(r, { n: take(r, evs), why: '' });
    } catch (e) { state.set(r, { n: 0, why: authNeeded(e) ? 'login' : 'down' }); log('groups', r, e?.message); return; }
    // How many messages this week. Only counted, never shown, so not checked one by one.
    const open = [...dir.values()].filter((g) => g.r === r && !g.priv), count = new Map<string, number>();
    try {
      for (let i = 0; i < open.length; i += 50) for (const e of await read(r, [{ kinds: CHAT, '#h': open.slice(i, i + 50).map((g) => g.id), since: now() - WEEK, limit: 500 }])) { const h = tag(e, 'h') || ''; count.set(h, (count.get(h) || 0) + 1); }
      for (const g of open) g.w = count.get(g.id) || 0;
    } catch (e) { log('groups week', r, e?.message); }
  }
  /** One group by name, for an invite or a group on a server that is not listed. */
  async function one(r: string, id: string) {
    const k = keyOf(r, id);
    if (!dir.has(k)) take(r, await read(r, [{ kinds: [39000, 39001, 39002], '#d': [id] }]));
    return dir.get(k);
  }
  /** Groups on the owner's own public list (kind 10009) start in Your groups. */
  async function ownList() {
    listed = true;
    try {
      const evs = [...await ingest.query([...cfg.indexRelays, ...ingest.graph.ownerRelays].slice(0, 8), [{ kinds: [10009], authors: [cfg.owner], limit: 1 }], 4000) as unknown as NostrEvent[] || []];
      const ev = store.getReplaceable(10009, cfg.owner) || evs[0];
      for (const t of ev?.tags || []) {
        const r = t[0] === 'group' && t[1] && t[2] ? plainRelay(t[2]) : '';
        if (r && ok(r) && !disk.left.includes(keyOf(r, t[1]))) disk.saved[keyOf(r, t[1])] ||= { r, id: t[1], name: (t[3] || '').slice(0, 80), pic: '', seen: now() };
      }
    } catch (e) { listed = false; log('groups list', e?.message); }
  }
  function refresh() {
    if (Date.now() - dirAt < 10 * 60000) return null;
    return reading ||= (async () => {
      await Promise.all([listed ? null : ownList(), ...all().map(server)]);
      const far = Object.entries(disk.saved).filter(([k]) => !dir.has(k));
      await Promise.all(far.map(([, s]) => one(s.r, s.id).catch((e) => log('group', s.r, e?.message))));
      for (const g of dir.values()) if (g.in && !disk.left.includes(g.k)) disk.saved[g.k] ||= { r: g.r, id: g.id, name: g.name, pic: g.pic, seen: now() };
      save(); dirAt = Date.now();
    })().finally(() => { reading = null; });
  }
  /** The last messages of each of the owner's groups, for the list and the unread counts. */
  function latest() {
    if (Date.now() - tailAt < 40000) return null;
    return tailing ||= (async () => {
      const by = new Map<string, string[]>();
      for (const s of Object.values(disk.saved)) by.set(s.r, [...by.get(s.r) || [], s.id]);
      await Promise.all([...by].map(async ([r, ids]) => {
        try {
          const evs = await read(r, ids.slice(0, 40).map((id) => ({ kinds: CHAT, '#h': [id], limit: 20 })), 5000);
          for (const id of ids) tails.set(keyOf(r, id), evs.filter((e) => tag(e, 'h') === id && !muted(e.pubkey)).sort((a, b) => b.created_at - a.created_at));
        } catch (e) { log('groups latest', r, e?.message); }
      }));
      tailAt = Date.now();
    })().finally(() => { tailing = null; });
  }

  const gist = (e: NostrEvent) => {
    const t = e.content.replace(/https?:\/\/\S+|nostr:\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 120), m = extract(e).media[0];
    return t || (m ? { image: 'Photo', video: 'Video', audio: 'Audio' }[m.type] : 'Link');
  };
  function show(k: string) {
    const g = dir.get(k), s = disk.saved[k], t = tails.get(k) || [], last = t.find(good);
    const r = g?.r || s!.r, pic = g?.pic || s?.pic;
    return {
      k, r, id: g?.id || s!.id, host: r.replace(/^wss?:\/\//, ''), name: g?.name || s?.name || 'Unnamed group', about: g?.about || '', pic: pic ? signer.img(pic, 96) : null,
      n: g?.n || 0, w: g?.w || 0, at: g?.at || 0, f: (g?.fol || []).slice(0, 5), fn: g?.fol.length || 0, priv: !!g?.priv, closed: !!g?.closed, mine: !!s, in: !!g?.in, admin: !!g?.admins.includes(cfg.owner), lost: !g,
      // Tiny, silent, nameless or test groups stay out of the way unless they are searched for.
      thin: !g?.name || /\b(test|testing|qa)\b/i.test(g.name) || (g.n < 3 && !g.w),
      un: s ? t.filter((e) => e.created_at > s.seen && e.pubkey !== cfg.owner).length : 0, last: last && s ? { pk: last.pubkey, text: gist(last), at: last.created_at } : null,
    };
  }
  async function home() {
    const wait = refresh();
    if (wait && !dirAt) await Promise.race([wait, new Promise((r) => setTimeout(r, 9000))]);
    const t = latest(); if (t && !tailAt) await Promise.race([t, new Promise((r) => setTimeout(r, 4000))]);
    const keys = new Set([...Object.keys(disk.saved), ...[...dir.values()].filter((g) => !g.priv || g.in).map((g) => g.k)]);
    const groups = [...keys].map(show), people = new Set(groups.flatMap((g) => [...g.f, ...g.last ? [g.last.pk] : []]));
    void ingest.names?.([...people], 5000).catch?.(() => {});
    return { groups, busy: !!reading, servers: all().map((r) => ({ r, host: r.replace(/^wss?:\/\//, ''), n: groups.filter((g) => g.r === r && !g.thin).length, why: state.get(r)?.why || '', own: disk.servers.includes(r) })), profiles: feed.cards([], [...people]).profiles };
  }

  // ---- one group ----
  function keep(x: Room, e: NostrEvent) {
    if (x.evs.has(e.id) || x.rx.has(e.id) || !good(e)) return;
    if (e.kind === 5 || e.kind === 9005) { for (const t of e.tags) if (t[0] === 'e') { const o = x.evs.get(t[1]); if (o && (e.kind === 9005 || o.pubkey === e.pubkey)) x.evs.delete(t[1]); } return; }
    (e.kind === 7 ? x.rx : x.evs).set(e.id, e);
    const box = e.kind === 7 ? x.rx : x.evs;
    if (box.size > MAX * 2) for (const o of [...box.values()].sort((a, b) => a.created_at - b.created_at).slice(0, box.size - MAX * 2)) box.delete(o.id);
  }
  /** Listens to a group while it is open on a screen. */
  function room(g: Meta) {
    let x = rooms.get(g.k);
    if (!x) {
      const y: Room = x = { evs: new Map(), rx: new Map(), need: '', end: () => {}, at: Date.now(), ready: Promise.resolve(), old: false };
      rooms.set(g.k, y);
      y.ready = new Promise((done) => {
        const t = setTimeout(done, 6000), stop = (why: string) => { y.need = why; clearTimeout(t); done(); };
        const sub = at(g.r).subscription([{ kinds: CHAT, '#h': [g.id], limit: 80 }, { kinds: [5, 7, 9005], '#h': [g.id], limit: 200 }], { reconnect: 3, ...NOWAIT }).subscribe({
          next: (m) => { if (m === 'EOSE') stop(''); else keep(y, m as NostrEvent); },
          error: (e) => { log('group', g.k, e?.message); stop(authNeeded(e) ? (at(g.r).authenticated ? 'member' : 'login') : 'down'); }, complete: () => stop(y.evs.size ? '' : 'down'),
        });
        y.end = () => { clearTimeout(t); sub.unsubscribe(); done(); };
      });
    }
    x.at = Date.now();
    return x;
  }
  const drop = (k: string) => { rooms.get(k)?.end(); rooms.delete(k); };
  const sweep = setInterval(() => { for (const [k, x] of rooms) if (Date.now() - x.at > 120000) drop(k); }, 60000);
  sweep.unref?.();
  async function find(q: URLSearchParams) {
    const k = String(q.get('g') || ''), s = disk.saved[k], g = dir.get(k) || (s && await one(s.r, s.id).catch(() => undefined));
    if (!g) throw new FetchError('That group is not answering. Its server may be down.', 404);
    return g;
  }
  async function view(q: URLSearchParams) {
    const what = q.get('k');
    if (what === 'home') return home();
    const g = await find(q), x = room(g);
    await x.ready;
    if (x.need === 'down' || x.need === 'login') { const why = x.need; if (why === 'down') drop(g.k); return { g: show(g.k), need: why, items: [], people: [], profiles: {} }; }
    if (x.need) return { g: show(g.k), need: x.need, items: [], people: [], profiles: {} };
    const before = Number(q.get('before')) || 0;
    if (before || (what === 'media' && !x.old)) {
      const got = await read(g.r, [{ kinds: CHAT, '#h': [g.id], limit: what === 'media' ? 300 : 80, ...(before ? { until: before } : {}) }]);
      if (what === 'media') { x.old = true; for (const e of got) if (extract(e).media.length) keep(x, e); } else for (const e of got) keep(x, e);
    }
    const seen = [...x.evs.values()].filter((e) => !muted(e.pubkey)).sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1));
    if (what === 'media') return { ...out(seen.filter((e) => extract(e).media.length).reverse().slice(0, 120)), g: show(g.k) };
    if (disk.saved[g.k] && q.get('see') === '1' && seen.length && seen.at(-1)!.created_at > disk.saved[g.k].seen) { disk.saved[g.k].seen = Math.min(now(), seen.at(-1)!.created_at); save(); }
    // Older pages are added at the top; media found further back is left out of the chat.
    const list = before || q.get('from') ? seen.filter((e) => e.created_at >= (Number(q.get('from')) || 0)).slice(-MAX) : seen.slice(-80);
    const people = [...new Set([...g.admins, ...g.fol, ...g.people])].slice(0, 60);
    await ingest.names?.([...new Set([...list.flatMap((e) => [e.pubkey, ...feed.mentionPks(e.content)]), ...people])], 2500).catch?.(() => {});
    const rx = new Map<string, Map<string, { n: number; me: boolean }>>();
    for (const e of x.rx.values()) {
      const id = e.tags.findLast((t) => t[0] === 'e')?.[1], c = e.content === '+' || !e.content ? '\u2665' : e.content;
      if (!id || muted(e.pubkey) || c === '-' || c.length > 8) continue;
      const m = rx.get(id) || rx.set(id, new Map()).get(id)!, o = m.get(c) || m.set(c, { n: 0, me: false }).get(c)!;
      o.n++; if (e.pubkey === cfg.owner) o.me = true;
    }
    const o = out(list, people);
    return { ...o, items: o.items.map((i) => ({ ...i, rx: [...rx.get(i.id) || []].map(([c, v]) => [c, v.n, v.me]) })), g: show(g.k), need: '', people, admins: g.admins, prev: seen.slice(-3).map((e) => e.id.slice(0, 8)) };
  }
  function out(evs: NostrEvent[], people: string[] = []) {
    const { items, profiles } = feed.cards(evs, people);
    return { items: items.map((i, n) => ({ ...i, re: tag(evs[n], 'q') || evs[n].tags.find((t) => t[0] === 'e')?.[1] || '' })), profiles };
  }

  // ---- what the owner does ----
  async function act(b: any) {
    const op = b?.op;
    if (op === 'server') {
      const r = plainRelay(String(b.r || ''));
      if (!ok(r)) throw new FetchError('That is not a server address. It looks like groups.example.com.', 400);
      if (b.on !== true) { disk.servers = disk.servers.filter((s) => s !== r); for (const [k, g] of dir) if (g.r === r && !disk.saved[k]) dir.delete(k); save(); return home(); }
      if (!all().includes(r)) {
        if (disk.servers.length >= 20) throw new FetchError('At most 20 added servers.', 400);
        await server(r);
        const st = state.get(r)!;
        if (st.why === 'down' || (!st.why && !st.n)) { state.delete(r); throw new FetchError(st.why ? 'That server did not answer.' : 'That server has no groups to show.', 404); }
        disk.servers.push(r); save();
      }
      return home();
    }
    if (op === 'invite') {
      const i = parseInvite(b.text);
      if (!i || !ok(i.r)) throw new FetchError('That is not a group invite. It starts with naddr1, or looks like server.com\u2019group.', 400);
      const g = await one(i.r, i.id).catch(() => undefined);
      if (!g) throw new FetchError('That group was not found. It may be hidden, or its server may be down.', 404);
      return { g: show(g.k), code: i.code };
    }
    const r = plainRelay(String(b?.r || ''));
    if (!ok(r)) throw new FetchError('bad server', 400);
    const ask = () => { const c = at(r).challenge; if (!c) throw new FetchError('This group\u2019s server wants you to sign in but did not say how.', 502); return { auth: { relay: r, challenge: c } }; };
    if (op === 'login') return at(r).authenticated ? { ok: true } : ask();
    const ev = b.ev as NostrEvent;
    if (!ev || typeof ev !== 'object' || ev.pubkey !== cfg.owner || !Array.isArray(ev.tags) || Math.abs(now() - ev.created_at) > 600 || !good(ev)) throw new FetchError('not signed by the owner', 400);
    if (op === 'auth') {
      if (ev.kind !== 22242 || tag(ev, 'challenge') !== at(r).challenge) throw new FetchError('That sign-in is out of date. Try again.', 400);
      const a = await at(r).auth(ev as any);
      if (!a.ok) throw new FetchError(refusal(a.message || ''), 403);
      for (const [k, x] of rooms) if (x.need && dir.get(k)?.r === r) drop(k);
      if (state.get(r)?.why === 'login') await server(r);
      return { ok: true };
    }
    if (op !== 'send' || !SIGNED.has(ev.kind) || JSON.stringify(ev).length > 64 * 1024) throw new FetchError('not allowed', 400);
    const id = tag(ev, 'h') || '', k = keyOf(r, id);
    if (!/^[\w-]{1,128}$/.test(id) && !dir.has(k)) throw new FetchError('no such group', 400);
    let a: { ok: boolean; message?: string };
    try { a = await at(r).publish(ev, { timeout: 9000, retries: 0, ...NOWAIT }); }
    catch (e) { if (authNeeded(e) && !at(r).authenticated) return ask(); log('group send', r, e?.message); throw new FetchError(authNeeded(e) ? refusal(e.reason || e.message) : 'This group\u2019s server did not answer. Nothing was sent.', 502); }
    const said = a.message || '', dup = /^duplicate|already/i.test(said);
    if (!a.ok && !dup && !(ev.kind === 9022 && /not.*(member|found)|unknown/i.test(said))) {
      if (/^auth-required/.test(said) && !at(r).authenticated) return ask();
      throw new FetchError(refusal(said), 403);
    }
    if (ev.kind === 9021 || ev.kind === 9007) {
      disk.left = disk.left.filter((x) => x !== k); disk.saved[k] = { r, id, name: dir.get(k)?.name || '', pic: dir.get(k)?.pic || '', seen: now() };
      save(); drop(k); tailAt = 0;
    } else if (ev.kind === 9022) { delete disk.saved[k]; const g = dir.get(k); if (g) g.in = false; disk.left = [...disk.left.filter((x) => x !== k), k].slice(-200); save(); }
    else if (ev.kind === 9002) { if (disk.saved[k]) disk.saved[k].name = (tag(ev, 'name') || disk.saved[k].name).slice(0, 80); dir.delete(k); await one(r, id).catch(() => {}); save(); }
    else { const x = rooms.get(k); if (x) keep(x, ev); tailAt = 0; }
    return { ok: true, k, pending: ev.kind === 9021 && /pending|review|approv/i.test(said) };
  }
  return { view, act, close() { clearInterval(sweep); for (const k of [...rooms.keys()]) drop(k); for (const r of pool.relays.values()) r.close(); } };
}
