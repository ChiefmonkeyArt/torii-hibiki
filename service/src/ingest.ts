// ingest.ts — reads the owner's social graph and their circle's posts.
// Outbox model (NIP-65): each followed author is read from the relays they
// say they write to, chosen by a greedy cover so a few relays reach most of
// the circle. Hibiki publishes to the owner's own write relays. A relay of the
// node's own is optional (ADR-0007). Nothing here holds a key.
import { RelayPool, RelayGroup } from 'applesauce-relay';
import { nip19 } from 'nostr-tools';
import { lastValueFrom, tap, timeout, catchError, of, ignoreElements, defaultIfEmpty } from 'rxjs';
import { limit } from './proxy.ts';
import type { Config, Filter, Log, NostrEvent, Store, Tagged } from './types.ts';
import type { Transport } from './nwc.ts';

/** What one relay said to a published event. */
interface Answer { relay: string; ok: boolean; message: string; pending?: boolean }
type Each = (e: NostrEvent) => void;

export const CONTENT_KINDS = [1, 6, 20, 21, 22, 30023, 9802, 30311, 30004];
export const ENGAGE_KINDS = [7, 6, 16, 9735];
export const DELETE_DAYS = 90; // kind 5 outlives anything it can delete (ADR-0004)
const HOUR = 3600, AWAY = 30 * 60000; // nobody looking for this long: sync this often (ADR-0013)
const QUOTE = /nostr:(note1[02-9ac-hj-np-z]{58}|nevent1[02-9ac-hj-np-z]+)/g;

export function writeRelays(ev: Tagged | null | undefined) {
  if (!ev) return [];
  return ev.tags.filter((t) => t[0] === 'r' && /^wss:\/\/[^\s]+$/.test(t[1] || '') && t[2] !== 'read')
    .map((t) => t[1].replace(/\/+$/, '')).slice(0, 8);
}

/** Greedy set cover: pick relays that reach the most uncovered authors. */
export function chooseRelays(outbox: Map<string, string[]>, authors: string[], max: number, fallback: string[]) {
  const uncovered = new Set(authors), plan = new Map<string, string[]>();
  const byRelay = new Map<string, Set<string>>();
  for (const a of authors) for (const r of outbox.get(a) || []) {
    if (!byRelay.has(r)) byRelay.set(r, new Set());
    byRelay.get(r)!.add(a);
  }
  while (plan.size < max && uncovered.size) {
    let best: string | null = null, bestN = 0;
    for (const [r, set] of byRelay) {
      if (plan.has(r)) continue;
      let n = 0; for (const a of set) if (uncovered.has(a)) n++;
      if (n > bestN) { best = r; bestN = n; }
    }
    if (!best || bestN < 1) break;
    const got = [...byRelay.get(best)!].filter((a) => uncovered.has(a));
    plan.set(best, got); for (const a of got) uncovered.delete(a);
  }
  if (uncovered.size) for (const r of fallback) plan.set(r, [...(plan.get(r) || []), ...uncovered]);
  return plan;
}

/** Publishes to every relay; resolves as soon as one accepts (or all have
 *  answered, or `ms` passes). Relays still working are marked pending and
 *  finish in the background. */
export async function firstAccepted(relays: string[], send: (url: string) => Promise<{ ok: boolean; message?: string }>, ms: number): Promise<Answer[]> {
  const results = new Map<string, Answer>();
  const each = relays.map((url) => Promise.resolve().then(() => send(url))
    .then((r) => ({ relay: url, ok: !!r?.ok, message: r?.message || '' }), (e) => ({ relay: url, ok: false, message: e?.message || 'failed' }))
    .then((r) => { results.set(url, r); return r; }));
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    new Promise<unknown>((res) => { each.forEach((p) => p.then((r) => { if (r.ok) res(r); })); Promise.all(each).then(res); }),
    new Promise((res) => { timer = setTimeout(res, ms); }),
  ]);
  clearTimeout(timer);
  return relays.map((url) => results.get(url) || { relay: url, ok: false, pending: true, message: '' });
}

const chunk = <T>(a: T[], n: number) => { const o: T[][] = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

export function makeIngest({ cfg, store, log = () => {} }: { cfg: Config; store: Store; log?: Log }) {
  const pool = new RelayPool();
  // Everything is read from the database; the store only checks and adds, and
  // does not keep a second copy (ADR-0013).
  const disk = store.database;
  const keep = (e: NostrEvent) => { try { return store.add(e); } finally { store.memory.prune(); } };
  const primary = cfg.primaryRelay ? [cfg.primaryRelay] : [];
  const general = cfg.indexRelays.slice(1); // the first index relay only takes profiles and lists
  const graph = { follows: new Set<string>(), hop2: new Map<string, number>(), fans: new Map<string, number>(), back: new Set<string>(), mutes: new Set<string>(), outbox: new Map<string, string[]>(), ownerRelays: [] as string[], updated: 0 };
  const state = { rev: 0, seen: Date.now(), lastSync: 0, lastGraph: 0, running: false, lastError: null as string | null, relaysUsed: 0 };

  // Relays that do not answer this server (some refuse data centres). Checked
  // each hour, so nobody's posts or names wait on a relay that never replies.
  const down = new Set<string>(), checked = new Set<string>();
  const answers = (url: string, ms = 6000) => new Promise<boolean>((done) => {
    let sub: { unsubscribe(): void } | null = null;
    const end = (ok: boolean) => { clearTimeout(t); done(ok); queueMicrotask(() => sub?.unsubscribe()); };
    const t = setTimeout(end, ms, false);
    try { sub = pool.relay(url).subscription([{ kinds: [0], authors: [cfg.owner], limit: 1 }]).subscribe({ next: () => end(true), error: () => end(false), complete: () => end(false) }); } catch { end(false); }
  });
  /** Checks relays not looked at this hour; true if any of them is down. */
  async function check(relays: Iterable<string>) {
    const fresh = [...new Set(relays)].filter((r) => r && !checked.has(r));
    const bad = (await Promise.all(fresh.map(async (r) => { checked.add(r); return (await answers(r)) ? '' : r; }))).filter(Boolean);
    for (const r of bad) down.add(r);
    if (bad.length) log('relays', `no answer from ${bad.join(' ')}`);
    return bad.length > 0;
  }

  /** Reads `filters` from `relays`, handing each event over as it arrives, so
   *  a large answer is never held in memory (ADR-0010). */
  async function read(relays: string[], filters: Filter[], ms: number, each: Each) {
    relays = [...new Set(relays)].filter((r) => r && !down.has(r));
    if (!relays.length) return;
    await lastValueFrom(pool.request(relays, filters, {
      timeout: ms + 3000,
      complete: RelayGroup.completeAfterIdle({ grace: 2500, idle: 1500, cap: ms }),
    }).pipe(tap(each), ignoreElements(), timeout(ms + 5000), catchError((e) => { log('req', relays.length, e.message); return of(null); }), defaultIfEmpty(null)));
  }
  /** Reads and stores; events already held are skipped before any checking. Resolves to how many were new. */
  async function pull(relays: string[], filters: Filter[], ms = 12000, each?: Each) {
    let n = 0, bad = 0, why = '';
    await read(relays, filters, ms, (e) => {
      each?.(e);
      try {
        if (!store.hasEvent(e.id) && keep(e)) n++;
      } catch (x) { bad++; why = x.message; } // one odd event must not end a sync
    });
    if (bad) log('skipped', bad, why);
    if (n && !state.running) state.rev++; // a sync counts once, at its end
    return n;
  }

  // ---- names: everyone Hibiki shows gets their profile looked up ----
  const finders = [...primary, ...(cfg.profileRelays || []), ...cfg.indexRelays];
  const wanted = new Set<string>(), tried = new Set<string>();
  const nameless = (pk: string) => !tried.has(pk) && !disk.hasReplaceable(0, pk);
  /** The feed calls this for anyone it has no profile for. */
  function want(pk: string) { if (wanted.size < 1000 && !tried.has(pk)) wanted.add(pk); }
  /** Looks up missing profiles, each person once an hour at most. */
  async function names(pks: string[] = [], ms = 5000) {
    const list = [...new Set([...pks, ...wanted])].filter(nameless).slice(0, 1500);
    wanted.clear();
    for (const p of list) tried.add(p);
    const four = limit(4);
    await Promise.all(chunk(list, 150).map((part) => four(() => pull(finders, [{ kinds: [0], authors: part }], ms))));
    return list.length;
  }

  const asked = new Set<string>(); // posts whose reactions were read in full this hour
  let known = new Set<string>(), graphAt = 0; // follows already read in full, and when
  async function loadGraph() {
    const started = Math.floor(Date.now() / 1000);
    down.clear(); checked.clear(); tried.clear(); asked.clear();
    const discover = finders;
    await check(discover);
    await pull(discover, [{ kinds: [0, 3, 10002, 10000], authors: [cfg.owner] }]);
    const k3 = disk.getReplaceable(3, cfg.owner);
    const mine = disk.getReplaceable(10002, cfg.owner);
    graph.ownerRelays = writeRelays(mine);
    graph.follows = new Set((k3?.tags || []).filter((t) => t[0] === 'p' && /^[0-9a-f]{64}$/.test(t[1])).map((t) => t[1]));
    graph.follows.delete(cfg.owner);
    graph.mutes = new Set((disk.getReplaceable(10000, cfg.owner)?.tags || []).filter((t) => t[0] === 'p').map((t) => t[1]));
    const follows = [...graph.follows];
    // One filter per kind, in small parts: relays cap each answer.
    // After the first full read, only what changed since.
    const kinds = [0, 10002, 3], readAll = async (list: string[], extra?: Filter) => { for (const part of chunk(list, 150)) await pull(discover, kinds.map((k) => ({ kinds: [k], authors: part, ...extra })), 15000); };
    await readAll(follows.filter((p) => !known.has(p)));
    await readAll(follows.filter((p) => known.has(p)), { since: graphAt - 2 * HOUR });
    known = new Set(follows.filter((p) => kinds.every((k) => disk.hasReplaceable(k, p)))); graphAt = started;
    graph.outbox = new Map([cfg.owner, ...follows].map((p) => [p, writeRelays(disk.getReplaceable(10002, p))]));
    // 2-hop: how many of your follows follow each pubkey you do not follow.
    // The same pass counts who your follows follow among themselves (ADR-0025).
    const hop2 = new Map<string, number>(), fans = new Map<string, number>(), back = new Set<string>();
    for (const p of follows) {
      const ev = disk.getReplaceable(3, p); // one at a time: together they fill 100 MB
      if (!ev) continue;
      for (const q of new Set(ev.tags.filter((t) => t[0] === 'p').map((t) => t[1]))) {
        if (q === cfg.owner) back.add(p);
        else if (graph.follows.has(q)) { if (q !== p) fans.set(q, (fans.get(q) || 0) + 1); }
        else if (!graph.mutes.has(q)) hop2.set(q, (hop2.get(q) || 0) + 1);
      }
    }
    graph.fans = fans; graph.back = back;
    graph.hop2 = new Map([...hop2].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 300));
    graph.updated = Date.now();
    log('graph', `${graph.follows.size} follows, ${graph.hop2.size} 2-hop`);
  }

  async function syncContent() {
    const now = Math.floor(Date.now() / 1000);
    const since = state.lastSync ? state.lastSync - 600 : now - 48 * HOUR;
    const authors = [cfg.owner, ...graph.follows];
    const up = () => new Map([...graph.outbox].map(([p, rs]) => [p, rs.filter((r) => !down.has(r))]));
    let plan = chooseRelays(up(), authors, cfg.maxOutboxRelays, general);
    for (let i = 0; i < 3 && await check(plan.keys()); i++) plan = chooseRelays(up(), authors, cfg.maxOutboxRelays, general);
    for (const r of primary) plan.set(r, authors);
    state.relaysUsed = plan.size;
    let n = 0;
    const four = limit(4); // relays at once
    await Promise.all([...plan].map(([relay, who]) => four(async () => {
      for (const part of chunk(who, 250)) n += await pull([relay], [{ kinds: CONTENT_KINDS, authors: part, since, limit: 500 }, { kinds: [5], authors: part, since, limit: 500 }]);
    })));
    // Explore: recent original posts from the strongest 2-hop accounts.
    const explore = [...graph.hop2.keys()].slice(0, 150);
    for (const part of chunk(explore, 150)) n += await pull([...primary, ...cfg.indexRelays], [{ kinds: [1, 20, 21, 22, 30023], authors: part, since: now - 24 * HOUR, limit: 400 }]);
    // Engagement on recent roots.
    const lately = <K extends 'id' | 'content' | 'pubkey'>(what: K, kinds: string) => disk.each<Pick<NostrEvent, K>>(`SELECT ${what} FROM events WHERE kind IN (${kinds}) AND created_at >= ? ORDER BY created_at DESC`, now - 48 * HOUR);
    const ids = [...lately('id', '1, 20, 21, 22, 30023')].map((e) => e.id);
    const engRelays = [...primary, ...[...plan.keys()].slice(0, 6)];
    // A new post's reactions are read in full, then only the latest (in full again each hour).
    const engage = async (list: string[], from: number) => { for (const part of chunk(list, 150)) n += await pull(engRelays, [{ kinds: [...ENGAGE_KINDS, 1, 5], '#e': part, since: from, limit: 2000 }]); };
    const seen = ids.filter((id) => asked.has(id)), fresh = ids.filter((id) => !asked.has(id));
    await engage(fresh, now - 72 * HOUR);
    if (seen.length) await engage(seen, since);
    for (const id of fresh) asked.add(id);
    // Quoted notes (nostr:note / nevent) so quote cards can render.
    const want = new Set<string>();
    for (const e of lately('content', '1')) for (const m of e.content.matchAll(QUOTE)) {
      try { const d = nip19.decode(m[1]) as any; const id = d.type === 'note' ? d.data : d.data.id; if (want.size < 300 && !disk.hasEvent(id)) want.add(id); } catch {}
    }
    for (const part of chunk([...want], 150)) n += await pull([...primary, ...cfg.indexRelays], [{ ids: part }], 8000);
    // Names for your circle, explore and everyone who posted or replied lately.
    await names([...authors, ...explore, ...[...lately('pubkey', '1')].map((e) => e.pubkey)], 12000);
    state.lastSync = now;
    log('sync', `${n} new events from ${plan.size} relays`);
  }

  function prune() {
    const now = Math.floor(Date.now() / 1000), db = disk;
    try {
      db.removeByFilters({ kinds: [...CONTENT_KINDS, ...ENGAGE_KINDS, 1111], until: now - cfg.retainDays * 86400 });
      db.pruneEngagement(now - (cfg.engageDays ?? cfg.retainDays) * 86400, cfg.owner);
      db.removeByFilters({ kinds: [5], until: now - DELETE_DAYS * 86400 });
    } catch (e) { log('prune', e.message); }
  }

  async function tick() {
    if (state.running) return;
    state.running = true;
    try {
      if (Date.now() - state.lastGraph > HOUR * 1000) { await loadGraph(); state.lastGraph = Date.now(); prune(); }
      await syncContent();
      state.lastError = null;
    } catch (e) { state.lastError = e.message; log('tick', e.stack || e.message); }
    finally { state.running = false; state.rev++; }
  }
  /** The timer: every few minutes while someone is looking, else every half hour. */
  const due = () => { if (Date.now() - state.seen < AWAY || Date.now() - state.lastSync * 1000 >= AWAY) tick(); };
  /** The owner opened a page: if they were away, catch up now. */
  function present() { const back = Date.now() - state.seen >= AWAY; state.seen = Date.now(); if (back) tick(); }

  /** On-demand: replies for a thread, fetched live from the author's outbox. */
  async function fetchThread(root: string) {
    const ev = disk.getEvent(root);
    const relays = [...primary, ...(ev ? graph.outbox.get(ev.pubkey) || [] : []), ...general];
    await pull(relays.slice(0, 8), [{ kinds: [1, 7, 9735], '#e': [root], limit: 300 }], 5000);
  }
  async function fetchEvent(id: string) {
    if (disk.getEvent(id)) return disk.getEvent(id);
    await pull([...primary, ...cfg.indexRelays], [{ ids: [id] }], 5000);
    return disk.getEvent(id);
  }

  /** On-demand: a person's profile, follow list, relay list and recent posts, for their profile page. */
  async function fetchAuthor(pk: string) {
    const relays = [...primary, ...(graph.outbox.get(pk) || writeRelays(disk.getReplaceable(10002, pk))).slice(0, 4), ...finders];
    await pull(relays.filter((r) => !down.has(r)).slice(0, 8), [{ kinds: [0, 10002], authors: [pk] }, { kinds: [3], authors: [pk], limit: 1 }, { kinds: [1, 6, 20, 21, 22, 30023], authors: [pk], limit: 60 }, { kinds: [5], authors: [pk], limit: 100 }], 5000);
  }
  /** A relay where this person's posts can be found, as a hint in shared links. */
  const hint = (pk: string) => [...(graph.outbox.get(pk) || writeRelays(disk.getReplaceable(10002, pk))), ...general].find((r) => !down.has(r)) || '';
  /** Someone looked up by their key: their name and who they follow. */
  const fetchCard = (pk: string) => pull(finders, [{ kinds: [0, 3], authors: [pk] }], 4000);
  async function fetchProfile(pk: string) {
    if (!disk.getReplaceable(0, pk)) await pull(finders, [{ kinds: [0], authors: [pk] }], 4000);
    return disk.getReplaceable(0, pk);
  }
  /** Reads `filters` from `relays`, keeps what arrives and returns it. */
  async function query(relays: string[], filters: Filter[], ms = 5000) { const evs: NostrEvent[] = []; await pull(relays, filters, ms, (e) => evs.push(e)); return evs; }

  // Owner-signed events go to the owner's write relays (or the general index
  // relays until their list is known) and the node relay, if there is one.
  // The event is stored first, so it shows in Hibiki at once; the answer
  // comes back as soon as one relay accepts it (or after 3 s), and the
  // slower relays finish in the background.
  async function publish(ev: NostrEvent, firstWithin = 3000) {
    keep(ev); state.rev++;
    const relays = [...new Set([...primary, ...(graph.ownerRelays.length ? graph.ownerRelays : general)])].slice(0, 8);
    const out = await firstAccepted(relays, (url) => pool.relay(url).publish(ev, { timeout: 8000 }), firstWithin);
    const failed = out.filter((r) => !r.ok && !r.pending);
    if (failed.length) log('publish', failed.map((r) => `${r.relay}: ${r.message}`).join('; '));
    return out;
  }

  // Wallet Connect transport: live subscription opened before the request is
  // sent (answers are ephemeral and never stored by relays). Nothing is kept.
  const nwcTransport: Transport = {
    // Ready once every relay is listening or has failed, or after 2.5 seconds.
    // Each is asked directly: a subscription across relays never says EOSE.
    listen(relays, filter, onEvent, onReady) {
      const waiting = new Set(relays);
      let ready = false;
      const fire = () => { if (!ready) { ready = true; clearTimeout(t); onReady(); } };
      const settled = (url: string) => { waiting.delete(url); if (!waiting.size) fire(); };
      const t = setTimeout(fire, 2500);
      const subs = relays.map((url) => pool.relay(url).subscription([filter]).subscribe({
        next: (m) => { if (m === 'EOSE') settled(url); else onEvent(m); },
        error: (e) => { log('nwc sub', e?.message); settled(url); },
        complete: () => settled(url),
      }));
      return () => { clearTimeout(t); for (const s of subs) s.unsubscribe(); };
    },
    send: (relays, ev) => pool.publish(relays, ev, { timeout: 8000 }).catch((e) => log('nwc send', e?.message)),
    query: async (relays, filters, ms) => { const evs: NostrEvent[] = []; await read(relays, filters, ms, (e) => evs.push(e)); return evs; },
  };
  async function fetchWallet() {
    await pull([...primary, ...graph.ownerRelays, ...cfg.indexRelays].slice(0, 10), [{ kinds: [30078], authors: [cfg.owner], '#d': ['hibiki/wallet'] }], 5000);
  }

  let timer: NodeJS.Timeout | undefined;
  return {
    graph, state, tick, due, present, prune, names, want, down, hint, fetchThread, fetchEvent, fetchAuthor, fetchCard, fetchProfile, fetchWallet, query, publish, nwcTransport,
    start() { tick(); timer = setInterval(due, cfg.syncMinutes * 60000); timer.unref?.(); },
    stop() { clearInterval(timer); },
  };
}
