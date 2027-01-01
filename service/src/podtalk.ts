// podtalk.ts — comments on podcast episodes and payments to shows (ADR-0019).
// A comment is a Nostr comment (kind 1111) tied to the episode's own ID, so any
// app using that ID can show it. A payment is split the way the show's feed
// asks. The node only fetches and checks invoices; the owner's own wallet pays
// them. GPL-3.0-or-later.
import { FetchError } from './safefetch.ts';
import { getJson, lnurlEndpoint, parseBolt11, MAX_SATS } from './zap.ts';
import type { makePodcasts } from './podcasts.ts';
import type { Config, Ingest, NostrEvent } from './types.ts';

interface Deps { cfg: Config; ingest: Ingest; pods: Pick<ReturnType<typeof makePodcasts>, 'about'>; profile: (pk: string) => unknown; get?: (url: string) => Promise<any> }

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

export function makePodTalk({ cfg, ingest, pods, profile, get = getJson }: Deps) {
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
  return { list, invoices };
}
