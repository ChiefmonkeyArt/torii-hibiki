// podtalk.ts — comments on podcast episodes and payments to shows (ADR-0019).
// A comment is a Nostr comment (kind 1111) tied to the episode's own ID, so any
// app using that ID can show it. A payment is split the way the show's feed
// asks. The node only fetches and checks invoices; the owner's own wallet pays
// them. GPL-3.0-or-later.
import { FetchError } from './safefetch.ts';
import { getJson, lnurlEndpoint, parseBolt11, MAX_SATS } from './zap.ts';
import type { makePodcasts } from './podcasts.ts';
import type { Config, Engagement, Ingest, NostrEvent } from './types.ts';

interface Deps { cfg: Config; ingest: Ingest; pods: Pick<ReturnType<typeof makePodcasts>, 'about' | 'byGuid' | 'linked'>; profile: (pk: string) => unknown; counts: (ids: string[]) => Map<string, Engagement>; get?: (url: string) => Promise<any> }

/** Relays where podcast apps post what people say about episodes. */
const ROOMS = ['wss://relay.fountain.fm', 'wss://relay.ditto.pub', 'wss://nos.lol'];

/** Whole sats for each share, adding up to exactly `sats`. A share too small for one sat gets none. */
export function divide<T extends { address: string; split: number }>(sats: number, to: T[]) {
  const by = new Map<string, T>();
  for (const p of to) { const k = p.address.toLowerCase(), had = by.get(k); by.set(k, had ? { ...had, split: had.split + p.split } : p); }
  const all = [...by.values()], sum = all.reduce((a, p) => a + p.split, 0);
  const cut = all.map((p) => { const x = sats * p.split / sum; return { ...p, sats: Math.floor(x), rest: x - Math.floor(x) }; });
  let left = sats - cut.reduce((a, p) => a + p.sats, 0);
  for (const p of [...cut].sort((a, b) => b.rest - a.rest)) if (left > 0) { p.sats++; left--; }
  return cut.filter((p) => p.sats > 0).sort((a, b) => b.sats - a.sats);
}

export function makePodTalk({ cfg, ingest, pods, profile, counts, get = getJson }: Deps) {
  /** The comments on one episode, newest first, with who wrote them. */
  async function list(id: unknown) {
    const item = 'podcast:item:guid:' + pods.about(id).guid;
    const relays = [cfg.primaryRelay, ...ingest.graph.ownerRelays, ...cfg.indexRelays.slice(1)].filter(Boolean).slice(0, 8);
    const evs = await ingest.query(relays, [{ kinds: [1111], '#I': [item], limit: 300 }, { kinds: [1111], '#i': [item], limit: 300 }], 4000);
    const tag = (e: NostrEvent, k: string) => e.tags.find((t) => t[0] === k)?.[1];
    const all = [...new Map(evs.map((e) => [e.id, e])).values()].filter((e) => !ingest.graph.mutes.has(e.pubkey) && e.content.trim() && e.created_at < Date.now() / 1000 + 600).sort((a, b) => b.created_at - a.created_at).slice(0, 300);
    await ingest.names(all.map((e) => e.pubkey), 3000);
    return {
      list: all.map((e) => ({ id: e.id, pk: e.pubkey, at: e.created_at, text: e.content.slice(0, 4000), sats: Math.min(MAX_SATS, Math.floor(Number(tag(e, 'amount')) / 1000)) || 0, to: tag(e, 'e') || null })),
      profiles: Object.fromEntries([...new Set(all.map((e) => e.pubkey))].map((p) => [p, profile(p)])),
    };
  }

  // ---- what the circle says about podcasts ----
  // Nobody shares what they are playing, so this is what people you follow post,
  // comment on or boost: posts that name an episode by its public ID.
  const WEEK = 7 * 86400, secs = () => Math.floor(Date.now() / 1000), ITEM = 'podcast:item:guid:';
  const posts = new Map<string, NostrEvent>();
  let asked = 0, counted = 0, busy: Promise<unknown> | null = null;
  const places = () => [...new Set([cfg.primaryRelay, ...ROOMS, ...ingest.graph.ownerRelays])].filter(Boolean).slice(0, 7);
  const guidOf = (e: NostrEvent) => e.tags.find((t) => (t[0] === 'i' || t[0] === 'I') && t[1]?.startsWith(ITEM))?.[1].slice(ITEM.length) || '';
  /** New posts every 3 minutes, their counts every 25 seconds, and only while someone has the page open. */
  async function gather() {
    const t = secs(), g = ingest.graph;
    if (t - asked > 180) {
      const who = [...g.follows], since = asked ? asked - 900 : t - WEEK, fs: { kinds: number[]; authors: string[]; '#k': string[]; since: number }[] = [];
      for (let i = 0; i < who.length; i += 250) fs.push({ kinds: [1, 1111], authors: who.slice(i, i + 250), '#k': ['podcast:item:guid'], since });
      if (fs.length) { asked = t; for (const e of await ingest.query(places(), fs, 5000)) if (g.follows.has(e.pubkey) && guidOf(e)) posts.set(e.id, e); }
    }
    for (const [id, e] of posts) if (e.created_at < t - WEEK || g.mutes.has(e.pubkey) || !g.follows.has(e.pubkey)) posts.delete(id);
    if (posts.size && t - counted > 25) {
      const since = counted ? counted - 120 : undefined, ids = [...posts.keys()].slice(-200); counted = t;
      await ingest.query(places(), [{ kinds: [1, 6, 7, 16, 9735], '#e': ids, limit: 500, ...(since ? { since } : {}) }], 3000);
    }
  }
  const tag1 = (e: NostrEvent, k: string) => e.tags.find((t) => t[0] === k)?.[1] || '';
  /** What someone's app says they sent with a post. Nothing proves it. */
  const sent = (e: NostrEvent) => Math.min(MAX_SATS, Math.floor(Number(tag1(e, 'amount')) / 1000) || Number(/boosted ([\d,]+) sats/i.exec(e.content)?.[1].replace(/,/g, '')) || 0);
  const said = (e: NostrEvent) => e.content.split('\n').filter((l) => !/boosted [\d,]+ sats/i.test(l)).join(' ').replace(/(https?:\/\/|nostr:)\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  /** The episodes talked about most this week, and the latest of it all. */
  async function circle() {
    await (busy ||= gather().finally(() => { busy = null; }));
    const all = [...posts.values()].sort((a, b) => b.created_at - a.created_at), by = new Map<string, NostrEvent[]>();
    for (const e of all) { const k = guidOf(e); by.set(k, [...(by.get(k) || []), e]); }
    const n = counts(all.map((e) => e.id)), sum = (l: NostrEvent[], f: (x: Engagement) => number) => l.reduce((a, e) => a + (n.has(e.id) ? f(n.get(e.id)!) : 0), 0);
    const top = (await Promise.all([...by].slice(0, 40).map(async ([key, l]) => {
      const ep = pods.byGuid(key), url = l.flatMap((e) => e.tags.map((t) => (t[0] === 'r' ? t[1] : t[2]))).find((u) => /^https:\/\/(fountain\.fm|onlyboosts\.social)\/episode\//.test(u || ''));
      const link = ep || !url ? null : await pods.linked(url).catch(() => null);
      const x = { key, ep, link, by: [...new Set(l.map((e) => e.pubkey))], text: l.map(said).find((s) => s.length > 12) || '', replies: sum(l, (c) => c.replies), likes: sum(l, (c) => c.ge - 2 * c.rp), reposts: sum(l, (c) => c.rp), sats: l.reduce((a, e) => a + sent(e), 0) + sum(l, (c) => c.z) };
      return { ...x, score: x.by.length * 5 + x.replies * 3 + x.reposts * 2 + x.likes + (x.text ? 3 : 0) + (x.ep ? 3 : 0) };
    }))).filter((x) => x.ep || x.link).sort((a, b) => b.score - a.score);
    const named = new Map(top.map((x) => [x.key, x]));
    const live = all.filter((e) => named.has(guidOf(e))).slice(0, 12).map((e) => { const x = named.get(guidOf(e))!, sats = sent(e); return { id: e.id, pk: e.pubkey, at: e.created_at, how: sats ? 'boost' : e.kind === 1111 ? 'comment' : 'share', sats, text: said(e), show: x.ep?.by || x.link!.show, ep: x.ep?.id || null, url: x.link?.url || null }; });
    const pks = [...new Set([...top.slice(0, 6).flatMap((x) => x.by.slice(0, 3)), ...live.map((x) => x.pk)])];
    return { top: top.slice(0, 6), live, profiles: Object.fromEntries(pks.map((p) => [p, profile(p)])) };
  }

  async function invoice(address: string, sats: number, note: string) {
    const fail = (j: any) => { if (j.status === 'ERROR') throw new FetchError(String(j.reason || 'wallet server error').slice(0, 120), 422); return j; };
    const j = fail(await get(lnurlEndpoint({ lud16: address })!));
    if (j.tag !== 'payRequest' || !/^https:\/\//.test(j.callback || '')) throw new FetchError('not a lightning pay address', 422);
    if (!(sats * 1000 >= Number(j.minSendable) && sats * 1000 <= Number(j.maxSendable))) throw new FetchError(`does not take ${sats} sats`, 422);
    const u = new URL(j.callback), room = Math.min(Number(j.commentAllowed) || 0, 500);
    u.searchParams.set('amount', String(sats * 1000));
    if (room > 0) u.searchParams.set('comment', note.slice(0, room));
    const pr = String(fail(await get(u.toString())).pr || '').toLowerCase();
    if (parseBolt11(pr).msat !== BigInt(sats * 1000)) throw new FetchError('sent an invoice for another amount', 422);
    return pr;
  }
  /** Checked invoices for one payment to a show, and why any share could not get one. */
  async function invoices(b: any) {
    const e = pods.about(b?.id), sats = Number(b?.sats), text = String(b?.text || '').trim();
    if (!e.pay) throw new FetchError('this show gives no Lightning address', 422);
    if (!Number.isInteger(sats) || sats < 1 || sats > MAX_SATS) throw new FetchError('bad amount', 400);
    const note = `${text ? text + ' \u00B7 ' : ''}${e.by}: ${e.title} \u00B7 ${b?.stream === true ? 'streamed' : 'sent'} from Hibiki`;
    const all = await Promise.all(divide(sats, e.pay.to).map(async (p) => {
      const x = { name: p.name || p.address, sats: p.sats };
      try { return { ...x, pr: await invoice(p.address, p.sats, note) }; } catch (err) { return { ...x, why: String(err.message).slice(0, 160) }; }
    }));
    return { title: e.title, by: e.by, show: e.show, guid: e.guid, link: e.link, parts: all.filter((p) => 'pr' in p), failed: all.filter((p) => 'why' in p) };
  }
  return { list, circle, invoices };
}
