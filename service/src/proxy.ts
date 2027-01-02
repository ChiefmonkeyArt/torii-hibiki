// proxy.ts — the three privacy proxies. Readers' browsers only ever talk to
// this node; upstream hosts see the node, never the reader.
import { pipeline } from 'node:stream';
import { fetchBuffer, open, FetchError } from './safefetch.ts';
import { sniff } from './imaging.ts';
import { unent, summarize } from './tldr.ts';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import type { Cache, Imager, Log, Preview, Signer } from './types.ts';
import type { Look } from './story.ts';

const RASTER = /^image\/(jpeg|png|gif|webp|avif)/;
const MEDIA = /^(video\/(mp4|webm|quicktime|x-m4v|mp2t)|audio\/(mpeg|mp3|mp4|ogg|opus|wav|x-wav|flac|aac|webm|x-m4a))/;
// Some podcast hosts send a plain "file" type; the address then says what it is.
const BY_NAME: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', mp4: 'video/mp4', m4v: 'video/mp4', ts: 'video/mp2t', m4s: 'video/mp4' };
const HLS = /mpegurl/;
const IMMUTABLE = 'public, max-age=604800, immutable';

/** Runs at most `n` jobs at once; the rest wait their turn. */
export function limit(n: number) {
  const line: (() => void)[] = []; let busy = 0;
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (busy >= n) await new Promise<void>((r) => line.push(r)); else busy++;
    try { return await job(); } finally { const next = line.shift(); if (next) next(); else busy--; }
  };
}

export function makeProxies({ signer, cache, imager, log = () => {} }: { signer: Signer; cache: Cache; imager: Imager | Promise<Imager>; log?: Log }) {
  // imager: a promise of { name, render(body, width) } from imaging.ts
  const im = Promise.resolve(imager);
  const inflight = new Map<string, Promise<Buffer>>();

  // A big picture takes a lot of memory, so one is converted while the next
  // downloads (ADR-0010, ADR-0013).
  const downloading = limit(2), converting = limit(1);
  const render = (url: string, w: number) => downloading(async () => {
    const { body, type } = await fetchBuffer(url, { cap: 8 * 1024 * 1024, accept: 'image/avif,image/webp,image/*' });
    if (!RASTER.test(type) && !sniff(body)) throw new FetchError('not a raster image', 415);
    // Re-encode (or strip, on the copy backend): removes EXIF/GPS and other metadata.
    return (await converting(async () => (await im).render(body, w))).body;
  });

  /** Size of a picture and whether it is a QR code, asked once per picture. A converter that cannot look lets every picture through. */
  async function look(url: string): Promise<Look> {
    const key = `look1|${url}`, hit = await cache.get(key);
    if (hit) return JSON.parse(hit.toString());
    const any = { w: 640, h: 480, qr: false }, one = (await im).look;
    if (!one) return any;
    const out = await downloading(async () => {
      const { body, type } = await fetchBuffer(url, { cap: 8 * 1024 * 1024, accept: 'image/avif,image/webp,image/*' });
      if (!RASTER.test(type) && !sniff(body)) throw new FetchError('not a raster image', 415);
      return converting(() => one(body));
    });
    await cache.put(key, Buffer.from(JSON.stringify(out)));
    return out;
  }

  async function img(req: IncomingMessage, res: ServerResponse, sig: string, w: string, u: string) {
    const url = signer.verifyImg(sig, w, u);
    if (!url) return send(res, 403, 'bad signature');
    const key = `img|${(await im).name}|${w}|${u}`;
    const hit = await cache.open(key);
    let out: Buffer | null = null;
    if (!hit) {
      let p = inflight.get(key);
      if (!p) { p = render(url, Number(w)).finally(() => inflight.delete(key)); inflight.set(key, p); }
      try { out = await p; } catch (e) { log('img', e.message); return send(res, e.status || 502, 'image unavailable'); }
      cache.put(key, out).catch(() => {});
    }
    const type = sniff(hit ? hit.head : out);
    if (!type) { hit?.close(); return send(res, 502, 'image unavailable'); }
    res.writeHead(200, { 'content-type': type, 'content-length': hit ? hit.size : out!.length, 'cache-control': IMMUTABLE, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" });
    if (hit) pipeline(hit.stream(), res, () => {}); else res.end(out);
  }

  async function media(req: IncomingMessage, res: ServerResponse, sig: string, u: string) {
    const url = signer.verifyMedia(sig, u);
    if (!url) return send(res, 403, 'bad signature');
    // A list of pieces is rewritten here, so it is always read whole.
    const range = !/\.m3u8(\?|$)/i.test(url) && /^bytes=\d*-\d*$/.test(req.headers.range || '') ? req.headers.range : undefined;
    let up: Awaited<ReturnType<typeof open>>;
    try { up = await open(url, { accept: 'video/*,audio/*,application/vnd.apple.mpegurl,*/*;q=0.5', timeout: 15000, maxRedirects: 8, headers: range ? { range } : {} }); }
    catch (e) { return send(res, e.status || 502, 'media unavailable'); }
    const r = up.res;
    let type = String(r.headers['content-type'] || '').toLowerCase();
    if (/^(application|binary)\/octet-stream|^$/.test(type)) type = BY_NAME[/\.(\w{2,4})(?:\?|$)/.exec(up.url)?.[1].toLowerCase() || /\.(\w{2,4})(?:\?|$)/.exec(url)?.[1].toLowerCase() || ''] || type;
    if (r.statusCode === 200 && HLS.test(type)) return playlist(r, up.url, res);
    r.setTimeout(30 * 60000); // a paused episode is not a dead one
    if (![200, 206].includes(r.statusCode!) || !MEDIA.test(type)) { r.destroy(); return send(res, 415, 'not playable media'); }
    const h: OutgoingHttpHeaders = { 'content-type': type.split(';')[0], 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" };
    for (const k of ['content-length', 'content-range']) if (r.headers[k]) h[k] = r.headers[k];
    res.writeHead(r.statusCode!, h);
    r.pipe(res);
    res.on('close', () => r.destroy());
  }

  /** A streamed video's list of pieces, with every address pointing back at this node. */
  async function playlist(r: IncomingMessage, base: string, res: ServerResponse) {
    let text = '';
    try { for await (const c of r) { text += c; if (text.length > 2 * 1024 * 1024) throw new FetchError('too large', 413); } }
    catch { r.destroy(); return send(res, 502, 'media unavailable'); }
    res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'private, max-age=60', 'x-content-type-options': 'nosniff' });
    res.end(rewriteHls(text, base, signer.media));
  }

  /** Link preview: title, description, site, image (signed), from OpenGraph. */
  async function link(url: string) {
    const key = `link4|${url}`;
    const hit = await cache.get(key);
    if (hit) return signed(JSON.parse(hit.toString()));
    const yt = ytId(url);
    if (yt) {
      // YouTube serves the node a "browser deprecated" page; its oEmbed answer has the real title.
      const { body } = await fetchBuffer(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${yt}`, { cap: 64 * 1024, accept: 'application/json' });
      const j = JSON.parse(body.toString('utf8'));
      const out: Preview = { url, ogType: 'video.other', site: 'YouTube', title: clip(j.title, 200), description: clip(j.author_name, 120), image: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
      await cache.put(key, Buffer.from(JSON.stringify(out)));
      return signed(out);
    }
    const { body, type, url: final } = await fetchBuffer(url, { cap: 1536 * 1024, accept: 'text/html,application/xhtml+xml' });
    if (!/text\/html|application\/xhtml/.test(type)) throw new FetchError('not html', 415);
    const html = body.toString('utf8');
    const out: Preview = parseOg(html, final);
    // Free extractive TL;DR from the page we already fetched (no AI, no third party).
    const sum = summarize(html, out.title);
    if (sum) { out.tldr = sum.tldr; out.readMinutes = out.readMinutes || sum.minutes; }
    await cache.put(key, Buffer.from(JSON.stringify(out)));
    return signed(out);
  }

  // The cache keeps raw addresses; signing at read time keeps previews valid if the secret changes.
  function signed(o: Preview): Preview {
    // unent here too, so previews cached before the Latin-1 names were added also read right.
    for (const k of ['title', 'description', 'site'] as const) if (typeof o[k] === 'string' && o[k].includes('&')) o[k] = unent(o[k]);
    // Titles are tidied when served, so previews cached earlier read the same.
    if (o.title) o.title = cleanTitle(o.title, o.site, o.url);
    return { ...o, image: o.image ? signer.img(o.image, 640) : null, icon: o.icon ? signer.img(o.icon, 96) : null };
  }

  return { img, media, link, look };
}

/** Keeps one size of a streamed video (720p, else the nearest below, else the smallest) and signs every address in it (ADR-0019). */
export function rewriteHls(text: string, base: string, sign: (u: string) => string | null) {
  const to = (u: string) => { try { return sign(new URL(u, base).toString()) || ''; } catch { return ''; } };
  const lines = text.split(/\r?\n/), out: string[] = [];
  const sizes = lines.flatMap((l, i) => { const h = /^#EXT-X-STREAM-INF:.*RESOLUTION=\d+x(\d+)/.exec(l); return h ? [{ i, h: Number(h[1]) }] : []; }).sort((a, b) => a.h - b.h);
  const pick = sizes.filter((s) => s.h <= 720).at(-1) || sizes[0];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (!l || l.startsWith('#EXT-X-I-FRAME-STREAM-INF')) continue;
    if (l.startsWith('#EXT-X-STREAM-INF') && pick && i !== pick.i) { i++; continue; }
    out.push(l[0] === '#' ? l.replace(/URI="([^"]+)"/g, (_, u) => `URI="${to(u)}"`) : to(l));
  }
  return out.join('\n') + '\n';
}

/** The video id of a YouTube address (watch, youtu.be, shorts, live, music), or null. */
export function ytId(u: string) {
  try {
    const x = new URL(u), h = x.hostname.replace(/^(www|m|music)\./, '');
    const id = h === 'youtu.be' ? x.pathname.slice(1).split('/')[0]
      : h === 'youtube.com' ? (x.searchParams.get('v') || (x.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/) || [])[1]) : null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

const clip = (s: unknown, n: number) => unent(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, n);

const SEP = /\s+[|\u00b7\u2022\u2013\u2014-]\s+|\s*::\s*/;
const norm = (s: unknown) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
/** "Headline - Site", "Site | Headline", "| Headline": keep the headline. Never returns less than the site name. */
export function cleanTitle(title: string, site: string, url: string) {
  const t = String(title || '').replace(/^[\s|\u00b7\u2022:\u2013\u2014-]+|[\s|\u00b7\u2022:\u2013\u2014-]+$/g, '');
  let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  const names = [norm(site), norm(host), norm(host.split('.').slice(-2).join('.')), norm(host.split('.').slice(-2, -1)[0])].filter((n) => n.length >= 3);
  // An ending may be the site plus a word ("CEASE report"); a leading part must be the site exactly.
  const isSite = (seg: string, loose: boolean) => { const n = norm(seg); return n.length >= 3 && seg.split(/\s+/).length <= 4 && names.some((x) => n === x || (loose && n.startsWith(x) && n.length - x.length <= 8)); };
  const parts = t.split(SEP);
  while (parts.length > 1 && isSite(parts[parts.length - 1], true)) parts.pop();
  while (parts.length > 1 && isSite(parts[0], false)) parts.shift();
  return parts.join(' - ').trim() || t;
}

export function parseOg(html: string, base: string) {
  const head = html.slice(0, 200000);
  const meta: Record<string, string> = {};
  for (const m of head.matchAll(/<meta\s+([^>]+?)\/?>/gi)) {
    const a: Record<string, string> = {};
    for (const p of m[1].matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) a[p[1].toLowerCase()] = p[3] ?? p[4];
    const k = (a.property || a.name || '').toLowerCase();
    if (k && a.content && !(k in meta)) meta[k] = a.content;
  }
  const title = meta['og:title'] || meta['twitter:title'] || (head.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1];
  let image = meta['og:image'] || meta['twitter:image'] || '';
  try { image = image ? new URL(unent(image), base).toString() : ''; } catch { image = ''; }
  if (!image.startsWith('https://')) image = '';
  const words = Number(meta['twitter:data1']?.match(/(\d+)\s*min/)?.[1]) || null;
  const abs = (u: string) => { try { const x = new URL(unent(u), base).toString(); return x.startsWith('https://') ? x : ''; } catch { return ''; } };
  // <link rel=canonical>, else og:url: the page's own official address (links.ts checks it is the same site).
  let canonical = '', icon = '', iconRank = 9;
  for (const m of head.matchAll(/<link\s+([^>]+?)\/?>/gi)) {
    const a: Record<string, string> = {};
    for (const p of m[1].matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) a[p[1].toLowerCase()] = p[3] ?? p[4];
    const rel = (a.rel || '').toLowerCase().split(/\s+/);
    if (!a.href) continue;
    if (rel.includes('canonical') && !canonical) canonical = abs(a.href);
    // Raster icons only (the image proxy re-encodes rasters); apple-touch-icon is usually a PNG.
    const r = rel.includes('apple-touch-icon') ? 0 : rel.includes('icon') && /\.(png|jpe?g|webp)(\?|$)/i.test(a.href) ? 1 : 9;
    if (r < iconRank) { iconRank = r; icon = abs(a.href); }
  }
  if (!canonical && meta['og:url']) canonical = abs(meta['og:url']);
  const ld: string[] = [];
  for (const m of html.slice(0, 600000).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi))
    for (const t of m[1].matchAll(/"@type"\s*:\s*(\[[^\]]*\]|"[^"]*")/g))
      for (const v of t[1].matchAll(/"([A-Za-z]+)"/g)) if (ld.length < 12 && !ld.includes(v[1])) ld.push(v[1]);
  return {
    ogType: clip(meta['og:type'], 40),
    canonical,
    ld,
    published: clip(meta['article:published_time'] || meta['og:article:published_time'] || '', 40) || null,
    price: !!(meta['product:price:amount'] || meta['og:price:amount']),
    // Shop pages often say og:type article (WordPress default); many cart buttons give them away.
    cart: (html.slice(0, 600000).match(/add[ _-]to[ _-](cart|basket|bag)\b/gi) || []).length >= 3,
    icon,
    url: base,
    site: clip(meta['og:site_name'] || new URL(base).hostname.replace(/^www\./, ''), 60),
    title: clip(title, 200),
    description: clip(meta['og:description'] || meta['twitter:description'] || meta.description, 400),
    image,
    readMinutes: words,
  };
}

function send(res: ServerResponse, code: number, msg: string) {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(msg);
}
