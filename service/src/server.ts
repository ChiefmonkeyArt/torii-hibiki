// server.ts — Hibiki feed service. Loopback HTTP behind Caddy.
//   /hibiki/api/*    owner API (session cookie from NIP-98 login)
//   /hibiki/img/*    signed image proxy (re-encoded WebP, EXIF stripped)
//   /hibiki/media/*  signed tap-to-play audio/video proxy with Range
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { EventStore } from 'applesauce-core';
import { HibikiEventDatabase, withDeletions } from './eventdb.ts';
import { loadConfig } from './config.ts';
import { makeSigner } from './signer.ts';
import { makeCache } from './imgcache.ts';
import { makeProxies } from './proxy.ts';
import { loadImager } from './imaging.ts';
import { makeIngest } from './ingest.ts';
import { makeFeed } from './feed.ts';
import { makeLinks } from './links.ts';
import { verifyNip98, checkPublish } from './auth.ts';
import { FetchError } from './safefetch.ts';
import { makeNwc } from './nwc.ts';
import { makeSignerHop, visitor } from './signerhop.ts';
import { makeZaps } from './zap.ts';
import { makeEmoji } from './emoji.ts';
import { makePodcasts } from './podcasts.ts';
import { makePodTalk } from './podtalk.ts';
import { makePics } from './story.ts';
import { makeNews } from './news.ts';
import { makeGroups } from './groups.ts';
import { makeCordn } from './cordn.ts';
import { makeMarmot } from './marmot.ts';
import { makeKeep } from './keep.ts';
import { encodeQR } from '../../web/qr.mjs';
import type { Config, Imager, Ingest, Links, Log, Store } from './types.ts';

type Req = http.IncomingMessage;
type Res = http.ServerResponse;
/** Parts a test can bring itself. */
interface Deps {
  groups?: { ok?: (u: string) => boolean; servers?: string[] };
  log?: Log; db?: HibikiEventDatabase; store?: Store; imager?: Imager; ingest?: Ingest; links?: Links;
  cordnConnect?: Parameters<typeof makeCordn>[0]['connect'];
  marmotOk?: (u: string) => boolean;
  zapGet?: Parameters<typeof makeZaps>[0]['get']; signerConnect?: NonNullable<Parameters<typeof makeSignerHop>[0]>['connect'];
}

export const VERSION = fs.readFileSync(new URL('../../VERSION', import.meta.url), 'utf8').trim();

export function createApp(cfg: Config, deps: Deps = {}) {
  const log: Log = deps.log || ((...a) => console.log(new Date().toISOString(), ...a));
  fs.mkdirSync(cfg.dataDir, { recursive: true, mode: 0o700 });
  const db = deps.db || new HibikiEventDatabase(path.join(cfg.dataDir, 'events.db'));
  const store = deps.store || new EventStore({ database: db }) as Store;
  if (!deps.store) { const d = withDeletions(store); if (d.replayed) log('store', `${d.replayed} deletions replayed`); }
  const signer = makeSigner(cfg.secret, cfg.basePath);
  const cache = makeCache(path.join(cfg.dataDir, 'cache'), cfg.imgCacheBytes);
  const imager = deps.imager ? Promise.resolve(deps.imager) : loadImager(cfg.imgBackend, log);
  let imgBackend = 'loading';
  imager.then((i) => { imgBackend = i.name; log('imaging', `image backend: ${i.name}`); }, (e) => log('imaging', e.message));
  const proxies = makeProxies({ signer, cache, imager, log });
  const ingest = deps.ingest || makeIngest({ cfg, store, log });
  const links = deps.links || makeLinks({ fetchMeta: proxies.link, log });
  const pics = makePics({ look: proxies.look, log });
  const feed = makeFeed({ cfg, store, ingest, signer, links, pics });
  const emoji = makeEmoji({ cfg, ingest, store: db, signer, profile: feed.profile, log });
  const zaps = makeZaps({ cfg, ingest, store: db, get: deps.zapGet });
  const pods = makePodcasts({ file: path.join(cfg.dataDir, 'podcasts.db'), signer, cache, log });
  const news = makeNews({ file: path.join(cfg.dataDir, 'news.db'), signer, pods, log });
  const groups = makeGroups({ file: path.join(cfg.dataDir, 'groups.json'), cfg, store, ingest, signer, feed, log, ...deps.groups });
  const talk = makePodTalk({ cfg, ingest, pods, profile: feed.profile, counts: feed.engagement, get: deps.zapGet });
  const nwc = makeNwc({ transport: ingest.nwcTransport });
  const hop = makeSignerHop({ connect: deps.signerConnect }), cordn = makeCordn({ cfg, connect: deps.cordnConnect }), marmot = makeMarmot({ cfg, ingest, ok: deps.marmotOk }), keep = makeKeep(cfg.dataDir);
  const seen = new Map<string, number>();
  const tries = new Map<string, number[]>();
  // At most `max` tries a minute per visitor; finished entries are swept so the map stays small.
  const tooFast = (what: string, ip: string, max: number) => {
    const k = what + visitor(ip), at = Date.now();
    if (tries.size > 500) for (const [x, t] of tries) if (at - t[t.length - 1] > 60000) tries.delete(x);
    const recent = (tries.get(k) || []).filter((x) => at - x < 60000);
    if (recent.length >= max) return true;
    tries.set(k, [...recent, at]);
    return false;
  };
  const B = cfg.basePath;

  // Finished pages, kept until something in them can have changed: a sync, the
  // owner's own post, a name or a link just read, or ten minutes; 15 seconds
  // while a sync runs (ADR-0013).
  const pages = new Map<string, { rev: string; body: Buffer }>();
  function page(name: string) {
    const { rev: n, running } = ingest.state, rev = `${n}|${ingest.graph.follows.size}|${links.rev?.()}|${name === 'today' ? pics.rev() : ''}|${Math.floor(Date.now() / (running ? 15000 : 600000))}`, hit = pages.get(name);
    if (hit?.rev === rev) return hit.body;
    pages.delete(name);
    const body = Buffer.from(JSON.stringify(feed.section(name)));
    pages.set(name, { rev, body });
    return body;
  }

  // While Today is open: new reactions to the posts on it, read from the relays
  // at most every 25 seconds however many pages ask (ADR-0029).
  let pulsed = 0, pulsing: Promise<unknown> | null = null;
  async function pulse(ids: string[], since: number) {
    const t = Math.floor(Date.now() / 1000);
    if (ids.length && t - pulsed > 25) {
      const from = Math.max(pulsed - 120, t - 900); pulsed = t;
      pulsing = ingest.query([cfg.primaryRelay, ...ingest.graph.ownerRelays, ...cfg.indexRelays.slice(1)].filter((r, i, a) => r && a.indexOf(r) === i && !ingest.down.has(r)).slice(0, 7), [{ kinds: [1, 6, 7, 16, 9735], '#e': ids, since: from, limit: 500 }], 3000).catch(() => {}).finally(() => { pulsing = null; });
    }
    await pulsing;
    const out = feed.pulse(ids, since);
    return { ...out, at: Math.max(out.at, pulsed) };
  }

  const json = (res: Res, code: number, obj: unknown, extra: http.OutgoingHttpHeaders = {}) => {
    const body = Buffer.isBuffer(obj) ? obj : JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra });
    res.end(body);
  };
  const cookie = (req: Req) => /(?:^|;\s*)hibiki_s=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  const authed = (req: Req) => (cfg.dev && req.socket.remoteAddress === '127.0.0.1' && !req.headers['x-forwarded-for']) || signer.verifySession(cookie(req)) === cfg.owner;
  const ipOf = (req: Req) => String(req.headers['x-real-ip'] || req.socket.remoteAddress);
  async function body(req: Req, cap = 70 * 1024) {
    let n = 0; const c: Buffer[] = [];
    for await (const b of req) { n += b.length; if (n > cap) throw new FetchError('body too large', 413); c.push(b); }
    return JSON.parse(Buffer.concat(c).toString('utf8') || 'null');
  }

  async function api(req: Req, res: Res, route: string, q: URLSearchParams) {
    const post = req.method === 'POST';
    // CSRF: POSTs need a custom header, which a cross-site form cannot send.
    if (post && req.headers['x-hibiki'] !== '1') return json(res, 403, { error: 'missing x-hibiki header' });
    if (route === 'health') return json(res, 200, { ok: true, version: VERSION, sync: ingest.state.lastSync, follows: ingest.graph.follows.size, img: imgBackend, error: ingest.state.lastError });
    if (route === 'login' && post) {
      if (tooFast('login', ipOf(req), 10)) return json(res, 429, { error: 'slow down' });
      const r = verifyNip98(req.headers.authorization, { url: `${cfg.origin}${B}/api/login`, method: 'POST', owner: cfg.owner, seen });
      if (!r.ok) return json(res, 401, { error: r.why });
      const secure = cfg.origin.startsWith('https://') ? '; Secure' : '';
      return json(res, 200, { ok: true }, { 'set-cookie': `hibiki_s=${signer.session(r.pubkey)}; HttpOnly; SameSite=Strict; Path=${B}/; Max-Age=2592000${secure}` });
    }
    if (route === 'logout' && post) return json(res, 200, { ok: true }, { 'set-cookie': `hibiki_s=; HttpOnly; SameSite=Strict; Path=${B}/; Max-Age=0` });
    if (route === 'me') return json(res, 200, { owner: cfg.owner, signedIn: authed(req), profile: feed.profile(cfg.owner), version: VERSION, signerRelays: cfg.signerRelays, cordn: cfg.cordn.key, cordnRelays: cfg.cordn.relays });
    // Remote signers (NIP-46, ADR-0008): open to visitors, because pairing comes before sign-in.
    if (route.startsWith('signer/') && post) {
      const own = authed(req), ip = ipOf(req);
      try {
        const b = await body(req, 100 * 1024);
        if (route === 'signer/open') return !own && tooFast('open', ip, 12) ? json(res, 429, { error: 'slow down' }) : json(res, 200, await hop.open(b || {}, { owner: own, ip }));
        if (route === 'signer/send') return json(res, 200, await hop.send(b?.tok, b?.ev, own));
        if (route === 'signer/poll') return json(res, 200, await hop.poll(b?.tok, Number(b?.after) || 0, own));
      } catch (e) { if (!e.status && !(e instanceof SyntaxError)) throw e; return json(res, e.status || 400, { error: e.status ? e.message : 'bad request' }); }
    }
    if (!authed(req)) return json(res, 401, { error: 'sign in as the owner of this node' });
    ingest.present?.();
    // Built once more if names it was missing have just been found.
    const named = async <T>(make: () => T) => { const out = make(); return await ingest.names?.() ? make() : out; };

    if (route === 'feed') {
      const name = q.get('section') || 'today'; let out = page(name);
      if (name === 'today' && pics.checking()) { await pics.settle(2000); out = page(name); } // right after a start: with its pictures
      ingest.names?.().catch(() => {}); return json(res, 200, out); }
    if (route === 'pulse') return json(res, 200, await pulse((q.get('ids') || '').split(',').filter((x) => /^[0-9a-f]{64}$/.test(x)).slice(0, 60), Number(q.get('since')) || 0));
    if (route === 'signal') return json(res, 200, feed.signal());
    let m: RegExpExecArray | null;
    if ((m = /^thread\/([0-9a-f]{64})$/.exec(route))) {
      if (q.get('live') !== '1') return json(res, 200, feed.thread(m[1]));
      await ingest.fetchThread(m[1]);
      return json(res, 200, await named(() => feed.thread(m![1])));
    }
    if ((m = /^note\/([0-9a-f]{64})$/.exec(route))) {
      await ingest.fetchEvent(m[1]);
      const n = feed.note(m[1]);
      return n ? json(res, 200, n) : json(res, 404, { error: 'not found' });
    }
    if ((m = /^share\/([0-9a-f]{64})$/.exec(route))) {
      await ingest.fetchEvent(m[1]);
      const x = feed.share(m[1]);
      return x ? json(res, 200, x) : json(res, 404, { error: 'post not found' });
    }
    if (route === 'link') {
      const url = q.get('url') || '';
      if (!signer.verifyLink(q.get('sig') || '', url)) return json(res, 403, { error: 'bad signature' });
      try { return json(res, 200, await proxies.link(url)); }
      catch (e) { return json(res, e.status && e.status < 500 ? 422 : 502, { error: e.message }); }
    }
    if (route === 'publish' && post) {
      const ev = await body(req);
      const why = checkPublish(ev, cfg.owner);
      if (why) return json(res, 400, { error: why });
      return json(res, 200, { ok: true, id: ev.id, relays: await ingest.publish(ev) });
    }
    if ((m = /^author\/([0-9a-f]{64})$/.exec(route))) {
      if (q.get('live') !== '1') return json(res, 200, feed.author(m[1]));
      await ingest.fetchAuthor(m[1]);
      return json(res, 200, await named(() => feed.author(m![1])));
    }
    // Emoji and stickers (ADR-0014): everything for the picker, a search for packs, add or remove one.
    if (route === 'emoji') {
      try {
        if (post) { const b = await body(req, 2048); return json(res, 200, await emoji.set(b?.a, b?.on === true)); }
        return json(res, 200, q.has('q') ? await emoji.find(q.get('q')) : await emoji.all());
      } catch (e) { if (!e.status) throw e; return json(res, e.status, { error: e.message }); }
    }
    // Podcasts (ADR-0019): shows, episodes, queue, favourites and places.
    if (route === 'pod' || (route === 'pod/pay' && post)) {
      try {
        if (route === 'pod/pay') return json(res, 200, await talk.invoices(await body(req, 16 * 1024)));
        if (!post && q.get('k') === 'talk') return json(res, 200, await talk.list(q.get('id')));
        if (!post && q.get('k') === 'circle') return json(res, 200, await talk.circle());
        return json(res, 200, post ? await pods.act(await body(req, 1024 * 1024)) : await pods.view(q));
      }
      catch (e) { log('podcast', e.message); return json(res, e.status && e.status < 500 ? e.status : 502, { error: e.message }); }
    }
    // White Noise groups (ADR-0026): sealed events to and from the relays a group uses.
    if (route.startsWith('marmot/')) {
      if (!post) return json(res, 405, { error: 'POST only' });
      try { return json(res, 200, await marmot.act(route.slice(7), await body(req, 250 * 1024))); } catch (e) { if (!e.status) throw e; return json(res, e.status, { error: e.message }); }
    }
    // News (ADR-0020): the front page, sections, sources and settings. The list of sources also comes as a file.
    if (route.startsWith('cordn/')) {
      try {
        // Names and pictures only: who is in a private group is the browser's to ask about.
        if (route === 'cordn/people') {
          const who = String(q.get('q') || '');
          if (/^[0-9a-f]{64}$/.test(who) && !ingest.graph.follows.has(who)) await ingest.fetchCard(who);
          return json(res, 200, await named(() => feed.people(who)));
        }
        if (!post) return json(res, 405, { error: 'POST only' });
        const b = await body(req, 160 * 1024);
        if (route === 'cordn/keep') return json(res, 200, keep.act(b));
        if (route === 'cordn/cards') {
          const pks: string[] = (Array.isArray(b?.pks) ? b.pks : []).filter((p: unknown) => typeof p === 'string' && /^[0-9a-f]{64}$/.test(p)).slice(0, 200);
          return json(res, 200, await named(() => feed.cards([], pks).profiles));
        }
        return json(res, 200, await cordn.act(route.slice(6), b));
      } catch (e) { return json(res, e.status && e.status < 500 ? e.status : 502, { error: e.message }); }
    }
    if (route === 'groups') {
      try { return json(res, 200, post ? await groups.act(await body(req, 128 * 1024)) : await groups.view(q)); }
      catch (e) { log('groups', e.message); return json(res, e.status && e.status < 500 ? e.status : 502, { error: e.message }); }
    }
    if (route === 'news') {
      try {
        if (post) return json(res, 200, await news.act(await body(req, 1024 * 1024)));
        const r = await news.view(q);
        if (typeof r !== 'string') return json(res, 200, r);
        res.writeHead(200, { 'content-type': 'text/x-opml; charset=utf-8', 'content-disposition': 'attachment; filename="hibiki-news.opml"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return res.end(r);
      } catch (e) { log('news', e.message); return json(res, e.status && e.status < 500 ? e.status : 502, { error: e.message }); }
    }
    // Zaps (NIP-57): look up, then fetch and check an invoice for an owner-signed request.
    if ((m = /^zap\/info\/([0-9a-f]{64})$/.exec(route))) {
      try { return json(res, 200, await zaps.describe(m[1])); }
      catch (e) { log('zap info', m[1].slice(0, 8), e.message); return json(res, e.status && e.status < 500 ? 422 : 502, { error: e.message }); }
    }
    // Wallet Connect: the browser's encrypted wallet record, and the relay hop to the wallet.
    if (route === 'wallet') {
      if (q.get('live') === '1') await ingest.fetchWallet().catch((e) => log('wallet fetch', e.message));
      const ev = db.getReplaceable(30078, cfg.owner, 'hibiki/wallet');
      return json(res, 200, { event: ev && ev.content ? ev : null });
    }
    if ((route === 'nwc/info' || route === 'nwc/request') && post) {
      try {
        const b = await body(req, 32 * 1024);
        if (route === 'nwc/info') return json(res, 200, await nwc.info(b?.relays, b?.pk));
        return json(res, 200, { event: await nwc.request(b?.relays, b?.ev, b?.check === true ? 20000 : undefined) });
      } catch (e) { log('nwc', e.message); return json(res, e.status === 504 || e.status === 429 ? e.status : e.status && e.status < 500 ? 422 : 502, { error: e.message }); }
    }
    if (route === 'zap/invoice' && post) {
      try {
        const r = await zaps.invoice(await body(req, 16 * 1024));
        if (!r.bound) log('zap invoice not bound to the request (wallet ignores NIP-57 hash); amount checked');
        return json(res, 200, { ...r, qr: encodeQR(('lightning:' + r.pr).toUpperCase()).rows });
      } catch (e) { log('zap invoice', e.message); return json(res, e.status && e.status < 500 ? 422 : 502, { error: e.message }); }
    }
    if ((m = /^zap\/receipt\/([0-9a-f]{64})$/.exec(route))) return json(res, 200, await zaps.receipt(m[1]));
    if (route === 'sync' && post) { ingest.tick(); return json(res, 202, { ok: true }); }
    return json(res, 404, { error: 'no such route' });
  }

  async function handle(req: Req, res: Res) {
    const u = new URL(req.url!, 'http://x');
    const p = u.pathname;
    try {
      if (!p.startsWith(`${B}/`)) return json(res, 404, { error: 'not found' });
      const rest = p.slice(B.length + 1);
      let m: RegExpExecArray | null;
      if (rest.startsWith('api/')) return await api(req, res, rest.slice(4), u.searchParams);
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
      if ((m = /^img\/([\w-]{22})\/(\d{2,4})\/([\w-]{8,4000})$/.exec(rest))) return await proxies.img(req, res, m[1], m[2], m[3]);
      if ((m = /^media\/([\w-]{22})\/([\w-]{8,4000})$/.exec(rest))) return await proxies.media(req, res, m[1], m[2]);
      return json(res, 404, { error: 'not found' });
    } catch (e) {
      if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'internal error' });
      if (!e.status) log('error', e.stack || e.message);
    }
  }

  const server = http.createServer({ requestTimeout: 30000, headersTimeout: 10000 }, handle);
  return { server, store, ingest, feed, page, signer, pods, news, handle, close() { ingest.stop(); try { pods.close(); news.close(); groups.close(); } catch {} hop.close(); cordn.close(); marmot.close(); server.close(); imager.then((i) => i.stop?.(), () => {}); try { db.close(); } catch {} } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  const app = createApp(cfg);
  app.server.listen(cfg.port, cfg.host, () => console.log(`hibiki-feed v${VERSION} on ${cfg.host}:${cfg.port}${cfg.dev ? ' (DEV auth bypass)' : ''}`));
  app.ingest.start();
  // Read newly shared links in the background so News is sorted before it is opened (ADR-0005).
  const warm = () => { try { app.feed.warmLinks(); } catch (e) { console.log('links warm', e.message); } try { app.page('today'); } catch (e) { console.log('today', e.message); } }; // Today too, so its pictures are checked before it is opened
  setTimeout(warm, 90000).unref();
  setInterval(warm, cfg.syncMinutes * 60000).unref();
  // Podcast feeds, one at a time, every 15 minutes; an unchanged feed is not downloaded.
  const feeds = () => { app.pods.tick().catch((e) => console.log('podcasts', e.message)); };
  // News feeds of the sources the owner follows; nothing is read before News is first opened.
  const papers = () => { app.news.tick().catch((e) => console.log('news', e.message)); };
  setTimeout(papers, 20000).unref();
  setInterval(papers, 5 * 60000).unref();
  setTimeout(feeds, 60000).unref();
  setInterval(feeds, 5 * 60000).unref();
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { app.close(); process.exit(0); });
}
