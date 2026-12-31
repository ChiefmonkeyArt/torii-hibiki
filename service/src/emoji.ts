// emoji.ts — emoji and stickers (ADR-0014). Standard emoji, the Bitcoin set
// and the sticker pictures ship with Hibiki; packs made by people on Nostr
// (NIP-30, NIP-51 kind 30030) are found on relays, checked and kept in one
// small file. Every picture reaches the browser through this node.
import fs from 'node:fs';
import path from 'node:path';
import { FetchError } from './safefetch.ts';
import { valid } from './nwc.ts';
import { tag } from './nostr.ts';
import type { Config, Feed, Filter, Ingest, Log, NostrEvent, Post, Signer } from './types.ts';
import type { HibikiEventDatabase } from './eventdb.ts';

/** Rows are [code, name, file hash, size?]. */
interface Shipped { std: unknown; symbols: [string, string[][]][]; stickers: string[][]; servers: string[] }
/** A pack as kept on disk: its address, name and [code, picture address] pairs. */
interface Pack { a: string; name: string; e: [string, string][] }
interface Found { a: string; name: string; n: number; pic: string; pk: string; at: number }

const read = (u: string) => JSON.parse(fs.readFileSync(new URL(u, import.meta.url), 'utf8'));
const SET: Shipped = read('../src/emoji.json'); // also right from the built file in dist/ (ADR-0013)
const OWN = new Set([...SET.symbols.flatMap((g) => g[1]), ...SET.stickers].map((r) => r[2]));
const ADDR = /^30030:([0-9a-f]{64}):([^\n]{0,200})$/;
const FIRST = '30030:43baaf0c28e6cfb195b17ee083e19eb3a4afdfac54d9b6baf170270ed193e34c:Nostr'; // a working, Nostr-themed starter pack
const MAX = 300, MAX_PACKS = 30, HOUR = 3600e3;

/** Address of a picture: Hibiki's own ones are on this node already, the rest go through the image proxy. */
export function picture(signer: Signer, url: string | null | undefined, w: number, base = '/hibiki') {
  const m = /\/([0-9a-f]{64})\.webp$/.exec(url || '');
  return m && OWN.has(m[1]) ? `${base}/stickers/${m[1]}.webp` : signer.img(url, w);
}

/** { code: picture } for the custom emoji an event's own text uses. */
export function emojiMap(ev: Post, signer: Signer) {
  let out: Record<string, string> | undefined, n = 0;
  for (const t of ev.tags) {
    if (t[0] !== 'emoji' || n >= 50 || !t[1] || t[1].length > 60 || !ev.content.includes(`:${t[1]}:`)) continue;
    const src = picture(signer, t[2], 96);
    if (src) { (out ||= Object.create(null))[t[1]] = src; n++; }
  }
  return out;
}

/** A pack as Hibiki keeps it: address, name and [code, url] pairs. */
export function parsePack(ev: NostrEvent): Pack {
  const seen = new Set<string>(), e: Pack['e'] = [];
  for (const t of ev.tags) {
    if (t[0] !== 'emoji' || e.length >= MAX || !t[1] || t[1].length > 60 || !/^https:\/\/\S{4,600}$/.test(t[2] || '') || seen.has(t[2])) continue;
    seen.add(t[2]); e.push([t[1], t[2]]);
  }
  return { a: `30030:${ev.pubkey}:${tag(ev, 'd') || ''}`, name: (tag(ev, 'title') || tag(ev, 'name') || tag(ev, 'd') || 'Emoji').slice(0, 60), e };
}

export function makeEmoji({ cfg, ingest, store, signer, profile, log = () => {} }: { cfg: Config; ingest: Ingest; store: HibikiEventDatabase; signer: Signer; profile: Feed['profile']; log?: Log }) {
  const file = path.join(cfg.dataDir, 'emoji.json');
  const relays = () => [...new Set([cfg.primaryRelay, ...cfg.indexRelays.slice(1)])].filter(Boolean);
  const ask = async (filter: Filter & { kinds: number[] }, ms: number) => (await ingest.nwcTransport.query(relays(), [filter], ms)).filter((e) => e.kind === filter.kinds[0]);
  let packs: Pack[] | null = null, starting: Promise<void> | null = null, dir: Found[] | null = null, dirAt = 0, finding: Promise<void> | null = null;

  try { packs = JSON.parse(fs.readFileSync(file, 'utf8')); if (!Array.isArray(packs)) packs = null; } catch { /* first use */ }
  function save() { fs.writeFileSync(file + '.new', JSON.stringify(packs), { mode: 0o600 }); fs.renameSync(file + '.new', file); }

  /** The newest valid version of each pack asked for, in the order asked. */
  async function fetchPacks(addrs: string[]) {
    const by = new Map<string, NostrEvent>();
    const refs = addrs.map((a) => ADDR.exec(a)).filter((m) => m !== null);
    if (!refs.length) return [];
    const evs = await ask({ kinds: [30030], authors: [...new Set(refs.map((m) => m[1]))], '#d': [...new Set(refs.map((m) => m[2]))] }, 5000);
    for (const e of evs) { const a = `30030:${e.pubkey}:${tag(e, 'd') || ''}`; if (addrs.includes(a) && !(by.get(a)?.created_at! >= e.created_at) && valid(e)) by.set(a, e); }
    return addrs.map((a) => by.get(a)).filter((e) => e !== undefined).map(parsePack).filter((p) => p.e.length);
  }
  /** First use: the starter pack, and the packs on the owner's own public list. */
  async function start() {
    let mine: string[] = [];
    try {
      await ingest.query([...relays(), ...ingest.graph.ownerRelays].slice(0, 8), [{ kinds: [10030], authors: [cfg.owner], limit: 1 }], 4000);
      mine = (store.getReplaceable(10030, cfg.owner)?.tags || []).filter((t) => t[0] === 'a').map((t) => t[1]);
    } catch (e) { log('emoji list', e.message); }
    const got = await fetchPacks([...new Set([FIRST, ...mine])].slice(0, MAX_PACKS));
    if (got.length) { packs = got; save(); } // nothing found: asked again next time
  }
  const show = (p: Pack) => ({ a: p.a, name: p.name, e: p.e.map(([c, u]) => [c, u, signer.img(u, 96)]) });
  const url = (sha: string) => `https://${SET.servers[parseInt(sha.slice(0, 2), 16) % SET.servers.length]}/${sha}.webp`; // spread over several servers; changing this list or its order needs every new link checked
  const local = (sha: string) => `${cfg.basePath}/stickers/${sha}.webp`;

  async function list() {
    if (!packs) await (starting ||= start().catch((e) => log('emoji', e.message)).finally(() => { starting = null; }));
    return { packs: (packs || []).map(show) };
  }
  return {
    async all() {
      return { std: SET.std, symbols: SET.symbols.map(([name, rows]) => ({ name, e: rows.map(([c, , sha]) => [c, url(sha), local(sha)]) })),
        stickers: SET.stickers.map(([id, name, sha, dim]) => [id, name, url(sha), local(sha), dim, sha]), ...await list() };
    },
    /** Packs on Nostr by name. The directory is small text only and kept for an hour. */
    async find(q: string | null) {
      if (!dir || Date.now() - dirAt > HOUR) {
        await (finding ||= (async () => {
          const by = new Map<string, Found>();
          for (const e of await ask({ kinds: [30030], limit: 500 }, 7000)) {
            const p = parsePack(e), old = by.get(p.a);
            if (p.e.length && p.a.length < 270 && !(old?.at! >= e.created_at)) by.set(p.a, { a: p.a, name: p.name, n: p.e.length, pic: p.e[0][1], pk: e.pubkey, at: e.created_at });
          }
          if (by.size) { dir = [...by.values()]; dirAt = Date.now(); }
        })().finally(() => { finding = null; }));
      }
      const words = String(q || '').toLowerCase().slice(0, 60).trim(), known = (p: Found) => (ingest.graph.follows.has(p.pk) ? 1 : 0);
      return { found: (dir || []).filter((p) => p.name.toLowerCase().includes(words)).sort((a, b) => known(b) - known(a) || b.n - a.n).slice(0, 30)
        .map((p) => ({ a: p.a, name: p.name, n: p.n, pic: signer.img(p.pic, 96), by: store.getReplaceable(0, p.pk) ? profile(p.pk).name : '' })) };
    },
    async set(a: string, on: boolean) {
      if (!ADDR.test(a || '')) throw new FetchError('not an emoji pack', 400);
      if (!packs) await list();
      const rest = (packs || []).filter((p) => p.a !== a);
      if (on) {
        if (rest.length >= MAX_PACKS) throw new FetchError(`at most ${MAX_PACKS} packs`, 400);
        const [p] = await fetchPacks([a]);
        if (!p) throw new FetchError('that pack was not found', 404);
        rest.push(p);
      }
      packs = rest; save();
      return list();
    },
  };
}
