// podcasts.ts — podcasts in Listen and Watch (ADR-0019). RSS feeds are read by
// this node, kept as compact rows and only downloaded again when they changed.
// Followed shows, the queue, favourites and places stay here. Nothing is
// published, and episodes are streamed, never stored. GPL-3.0-or-later.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { open, fetchBuffer, FetchError } from './safefetch.ts';
import { limit } from './proxy.ts';
import { unent } from './tldr.ts';
import type { Cache, Log, Signer } from './types.ts';

const DAY = 86400, NEW_DAYS = 14, KEEP = 1000, FEED_CAP = 16 * 1024 * 1024;
export const now = () => Math.floor(Date.now() / 1000);
export const idOf = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const ID = /^[0-9a-f]{16}$/;
/** Podcast hosts still list http addresses; the same file is asked for over https. */
export const secure = (u: string) => { const s = unent(String(u || '')).trim().replace(/^(http|feed|podcast):\/\//i, 'https://'); return /^https:\/\/[^\s]{4,2000}$/.test(s) ? s : ''; };

// ---- reading a feed ---------------------------------------------------------
const RX = new Map<string, RegExp>();
const rx = (k: string, make: () => RegExp) => { let r = RX.get(k); if (!r) RX.set(k, r = make()); return r; };
/** The inside of the first <name> element, with CDATA opened and entities read. */
export const inner = (x: string, name: string) => {
  const m = rx('t' + name, () => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i')).exec(x);
  if (!m) return '';
  return /<!\[CDATA\[/.test(m[1]) ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1') : unent(m[1]);
};
export const attrs = (tag: string) => { const a: Record<string, string> = {}; for (const p of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) a[p[1].toLowerCase()] = unent(p[3] ?? p[4]); return a; };
export const tags = (x: string, name: string) => [...x.matchAll(rx('a' + name, () => new RegExp(`<${name}\\s[^>]*>`, 'gi')))].map((m) => attrs(m[0]));
export const line = (s: string, n: number) => unent(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, n);
/** Show notes as plain words. Links keep their address, so the page can make them pressable. */
export function words(html: string, n = 6000) {
  const s = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, u, t) => { const w = line(t, 300), a = unent(u); return /^https?:/.test(w) || !/^https?:/.test(a) ? w : `${w} ${a}`; })
    .replace(/<li[^>]*>/gi, '\n\u2022 ').replace(/<br[^>]*>|<\/(p|div|h\d|ul|ol)>/gi, '\n').replace(/<[^>]*>/g, '');
  return unent(s).replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
}
export function seconds(s: string) {
  const p = String(s || '').trim().split(':').map(Number);
  return p.some((x) => !Number.isFinite(x)) ? 0 : Math.round(p.reduce((a, x) => a * 60 + x, 0));
}
interface Payee { name: string; address: string; split: number; type: string }
const value = (x: string) => {
  const block = /<podcast:value\s[\s\S]*?<\/podcast:value>/i.exec(x)?.[0] || '';
  const to: Payee[] = tags(block, 'podcast:valueRecipient').slice(0, 20).map((a) => ({ name: line(a.name || '', 80), address: a.address || '', split: Number(a.split) || 0, type: a.type || '' })).filter((p) => p.address && p.split > 0);
  return to.length ? JSON.stringify(to) : null;
};
/** Who can be paid, and who cannot: only a Lightning address can be paid from here.
 *  Nothing at all when that would leave out more than half of what the show asks for. */
export function payees(v: string | null | undefined) {
  const all = JSON.parse(v || '[]') as Payee[], to = all.filter((p) => p.type === 'lnaddress' && /^[\w.+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(p.address));
  const sum = (l: Payee[]) => l.reduce((a, p) => a + p.split, 0);
  return to.length && sum(to) * 2 >= sum(all) ? { to, left: all.filter((p) => !to.includes(p)).map((p) => p.name || p.address.slice(0, 12)) } : null;
}
/** The video to use: 720p, else the nearest size below, else the smallest there is. Streams sort out their own size (proxy.ts). */
function video(x: string) {
  const all = [...x.matchAll(/<podcast:alternateEnclosure\s[^>]*>[\s\S]*?<\/podcast:alternateEnclosure>/gi)].map((m) => {
    const a = attrs(m[0].slice(0, m[0].indexOf('>') + 1));
    return { type: (a.type || '').toLowerCase(), h: Number(a.height) || 0, url: tags(m[0], 'podcast:source').map((s) => secure(s.uri)).find(Boolean) || '' };
  }).filter((v) => v.url && (/^video\/(mp4|webm|x-m4v)/.test(v.type) || /mpegurl/.test(v.type)));
  const files = all.filter((v) => !/mpegurl/.test(v.type)).sort((a, b) => a.h - b.h);
  return files.filter((v) => v.h <= 720).at(-1) || all.find((v) => /mpegurl/.test(v.type)) || files[0] || null;
}
export interface Ep { guid: string; title: string; date: number; dur: number; audio: string; video: string; vtype: string; art: string; about: string; chapters: string; transcript: string; value: string | null; link: string }
export function parseFeed(xml: string) {
  const at = xml.search(/<item[\s>]/i), head = (at < 0 ? xml : xml.slice(0, at)).replace(/<podcast:liveItem[\s\S]*?<\/podcast:liveItem>/gi, '');
  if (!/<(rss|rdf)/i.test(head.slice(0, 5000)) || !/<channel[\s>]/i.test(head)) throw new FetchError('that address is not a podcast feed', 422);
  const eps: Ep[] = [];
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const x = m[0], enc = tags(x, 'enclosure').find((e) => /^(audio|video)\//.test(e.type || '') || /\.(mp3|m4a|mp4|ogg|opus|aac)(\?|$)/i.test(e.url || ''));
    const src = secure(enc?.url || ''), isVid = /^video\//.test(enc?.type || '');
    const alt = video(x);
    if (!src && !alt) continue;
    const text = ['content:encoded', 'description', 'itunes:summary'].map((n) => inner(x, n)).sort((a, b) => b.length - a.length)[0];
    const tr = tags(x, 'podcast:transcript').filter((t) => /srt|vtt|subrip/.test(t.type || '')).map((t) => secure(t.url)).find(Boolean) || '';
    eps.push({ guid: line(inner(x, 'guid'), 500) || src, title: line(inner(x, 'title'), 300) || 'Untitled', date: Math.min(now(), Math.floor(Date.parse(inner(x, 'pubDate')) / 1000) || 0), dur: seconds(inner(x, 'itunes:duration')),
      audio: src || alt!.url, video: alt?.url || (isVid ? src : ''), vtype: alt ? (/mpegurl/.test(alt.type) ? 'hls' : 'file') : isVid ? 'file' : '',
      art: secure(tags(x, 'itunes:image')[0]?.href || ''), about: words(text), chapters: secure(tags(x, 'podcast:chapters')[0]?.url || ''), transcript: tr, value: value(x), link: secure(inner(x, 'link')) });
  }
  eps.sort((a, b) => b.date - a.date);
  const image = tags(head, 'itunes:image')[0]?.href || inner(/<image[\s>][\s\S]*?<\/image>/i.exec(head)?.[0] || '', 'url');
  return { title: line(inner(head.replace(/<image[\s>][\s\S]*?<\/image>/i, ''), 'title'), 200) || 'Untitled show', author: line(inner(head, 'itunes:author'), 120), about: words(inner(head, 'description') || inner(head, 'itunes:summary'), 1500), art: secure(image), topic: line(tags(head, 'itunes:category')[0]?.text || '', 60), value: value(head), eps: eps.slice(0, KEEP) };
}
/** SRT or WebVTT captions as [seconds, words], joined into short paragraphs. */
export function parseCaptions(s: string) {
  const out: [number, string][] = [];
  for (const b of s.replace(/\r/g, '').split(/\n\n+/)) {
    const m = /(?:(\d+):)?(\d\d):(\d\d)[.,]\d+\s+-->[^\n]*\n([\s\S]+)/.exec(b);
    if (!m) continue;
    const t = Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), w = line(m[4], 1000), last = out.at(-1);
    if (!w) continue;
    if (last && last[1].length < 220 && !(last[1].length > 120 && /[.?!]$/.test(last[1]))) last[1] += ' ' + w; else out.push([t, w]);
  }
  return out;
}

/** Shows offered in Discover, by topic: made by tools/build-shows.mjs. */
interface Offer { url: string; title: string; by: string; art: string; video: boolean; sats: boolean; yt?: string }
const OFFERS = (JSON.parse(fs.readFileSync(new URL('../src/shows.json', import.meta.url), 'utf8')) as [string, Offer[]][]).map(([topic, shows]) => [topic, shows.map((s) => ({ ...s, id: idOf(s.url), topic }))] as const);

// ---- the shelf --------------------------------------------------------------
type Row = Record<string, any>;
interface Deps { file: string; signer: Signer; cache: Pick<Cache, 'get' | 'put'>; log?: Log; get?: typeof open; read?: typeof fetchBuffer }

export function makePodcasts({ file, signer, cache, log = () => {}, get = open, read = fetchBuffer }: Deps) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS shows(id TEXT PRIMARY KEY, url TEXT, title TEXT, author TEXT, art TEXT, about TEXT, value TEXT, etag TEXT, modified TEXT, checked INT DEFAULT 0, error TEXT, follow INT DEFAULT 0, fav INT DEFAULT 0);
    CREATE TABLE IF NOT EXISTS eps(id TEXT PRIMARY KEY, show TEXT, title TEXT, date INT, dur INT, audio TEXT, video TEXT, vtype TEXT, art TEXT, about TEXT, chapters TEXT, transcript TEXT, value TEXT, guid TEXT, link TEXT);
    CREATE INDEX IF NOT EXISTS eps_show ON eps(show, date DESC);
    CREATE INDEX IF NOT EXISTS eps_guid ON eps(guid);
    CREATE TABLE IF NOT EXISTS marks(ep TEXT PRIMARY KEY, pos INT DEFAULT 0, dur INT DEFAULT 0, played INT DEFAULT 0, fav INT DEFAULT 0, at INT DEFAULT 0);
    CREATE TABLE IF NOT EXISTS queue(ep TEXT PRIMARY KEY, n REAL);
    CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);`);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('shows') WHERE name='topic'").get()) db.exec('ALTER TABLE shows ADD COLUMN topic TEXT'); // before v0.2.33
  // Shows whose name and picture are known before their feed is read, so adding one is instant.
  const known = new Map<string, { url: string; title: string; art: string; topic?: string; yt?: string }>(OFFERS.flatMap((g) => g[1]).map((s) => [s.id, s]));
  const Q = new Map<string, ReturnType<typeof db.prepare>>();
  const sql = (s: string) => { let q = Q.get(s); if (!q) Q.set(s, q = db.prepare(s)); return q; };
  const all = (s: string, ...a: any[]) => sql(s).all(...a) as Row[];
  const one = (s: string, ...a: any[]) => sql(s).get(...a) as Row | undefined;
  const run = (s: string, ...a: any[]) => { sql(s).run(...a); };
  const together = (f: () => void) => { db.exec('BEGIN'); try { f(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const reading = limit(1);

  // What each feed last held, to skip one sent again unchanged. `heavy`: large feeds whose server never says "unchanged".
  const held = new Map<string, string>(), heavy = new Set<string>();
  /** Reads one feed, if it changed since last time. */
  const refresh = (id: string) => reading(async () => {
    const s = one('SELECT * FROM shows WHERE id=?', id);
    if (!s) return;
    try {
      const { res } = await get(s.url, { accept: 'application/rss+xml,application/xml,text/xml,*/*', timeout: 20000, maxRedirects: 8, headers: { ...(s.etag ? { 'if-none-match': s.etag } : {}), ...(s.modified ? { 'if-modified-since': s.modified } : {}) } });
      if (res.statusCode === 304) { res.resume(); run('UPDATE shows SET checked=?, error=NULL WHERE id=?', now(), id); return; }
      if (res.statusCode !== 200) { res.resume(); throw new FetchError(`the show's server answered ${res.statusCode}`); }
      const parts: Buffer[] = []; let n = 0;
      const stop = setTimeout(() => res.destroy(new FetchError('the feed took too long', 504)), 60000);
      try { for await (const c of res) { n += c.length; if (n > FEED_CAP) { res.destroy(); throw new FetchError('the feed is too large', 413); } parts.push(c); } } finally { clearTimeout(stop); }
      const raw = Buffer.concat(parts), sum = crypto.createHash('sha256').update(raw).digest('hex');
      if (held.get(id) === sum) { if (n > 1e6) heavy.add(id); run('UPDATE shows SET checked=?, error=NULL WHERE id=?', now(), id); return; }
      const f = parseFeed(raw.toString('utf8'));
      held.set(id, sum);
      together(() => {
        run('UPDATE shows SET title=?, author=?, art=?, about=?, topic=?, value=?, etag=?, modified=?, checked=?, error=NULL WHERE id=?', f.title, f.author, f.art, f.about, known.get(id)?.topic || f.topic, f.value, res.headers.etag || null, res.headers['last-modified'] || null, now(), id);
        const kept = new Set(all('SELECT ep FROM marks UNION SELECT ep FROM queue').map((r) => r.ep)), seen = new Set<string>();
        for (const e of f.eps) {
          const k = idOf(`${s.url}|${e.guid}`); seen.add(k);
          run('INSERT OR REPLACE INTO eps VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', k, id, e.title, e.date, e.dur, e.audio, e.video, e.vtype, e.art, e.about, e.chapters, e.transcript, e.value, e.guid, e.link);
        }
        for (const r of all('SELECT id FROM eps WHERE show=?', id)) if (!seen.has(r.id) && !kept.has(r.id)) run('DELETE FROM eps WHERE id=?', r.id);
      });
    } catch (e) { run('UPDATE shows SET checked=?, error=? WHERE id=?', now(), String(e.message).slice(0, 200), id); throw e; }
  });
  /** A show's own video channel, for shows that only put video on YouTube. This node reads the
   *  channel's public list; a press opens YouTube itself. Shorts are left out. */
  async function videos(id: string) {
    const yt = known.get(id)?.yt;
    if (!yt) return;
    const x = (await read('https://www.youtube.com/feeds/videos.xml?channel_id=' + yt, { cap: 1024 * 1024 })).body.toString('utf8');
    const l = [...x.matchAll(/<entry>[\s\S]*?<\/entry>/g)].map(([e]) => ({ url: tags(e, 'link')[0]?.href || '', title: line(inner(e, 'title'), 300), date: Math.floor(Date.parse(inner(e, 'published')) / 1000) || 0, art: secure(tags(e, 'media:thumbnail')[0]?.url || '') })).filter((v) => /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]+$/.test(v.url));
    if (l.length) run('INSERT OR REPLACE INTO kv VALUES(?,?)', 'yt:' + id, JSON.stringify(l));
  }
  /** Every followed show not read for a quarter of an hour (an hour for `heavy` ones). Shows only looked at are dropped after a week. */
  let going = false;
  async function tick() {
    if (going) return; going = true;
    try {
      for (const r of all('SELECT id FROM shows WHERE follow=0 AND fav=0 AND checked<? AND id NOT IN (SELECT show FROM eps WHERE id IN (SELECT ep FROM marks UNION SELECT ep FROM queue))', now() - 7 * DAY)) together(() => { run('DELETE FROM eps WHERE show=?', r.id); run('DELETE FROM shows WHERE id=?', r.id); });
      for (const r of all('SELECT id, url, checked FROM shows WHERE follow=1 AND checked<? ORDER BY checked', now() - 850)) {
        if (heavy.has(r.id) && r.checked > now() - 3500) continue;
        await refresh(r.id).catch((e) => log('podcast', r.url, e.message));
        await videos(r.id).catch((e) => log('podcast videos', r.url, e.message));
      }
    } finally { going = false; }
  }

  // ---- what the page gets ----
  const EP = `SELECT e.id, e.show, e.title, e.date, e.dur, e.art, e.vtype, s.title AS by, s.art AS sart, m.pos, m.dur AS mdur, m.played, m.fav, q.n FROM eps e JOIN shows s ON s.id=e.show LEFT JOIN marks m ON m.ep=e.id LEFT JOIN queue q ON q.ep=e.id`;
  const NEW = `s.follow=1 AND COALESCE(m.played,0)=0 AND e.date>?`;
  const ep = (r: Row) => ({ id: r.id, show: r.show, title: r.title, by: r.by, date: r.date, dur: r.mdur || r.dur, art: signer.img(r.art || r.sart, 96), vt: r.vtype || '', pos: r.pos || 0, played: !!r.played, fav: !!r.fav, q: r.n != null });
  const show = (r: Row) => ({ id: r.id, title: r.title, topic: r.topic || known.get(r.id)?.topic || '', wait: !r.checked, art: signer.img(r.art, 96), follow: !!r.follow, fav: !!r.fav, n: r.n || 0, error: r.error || null });
  const since = () => now() - NEW_DAYS * DAY;
  function home() {
    const cur = one('SELECT v FROM kv WHERE k=?', 'now')?.v;
    const n = (s: string, ...a: any[]) => one(`SELECT COUNT(*) AS n FROM eps e JOIN shows s ON s.id=e.show LEFT JOIN marks m ON m.ep=e.id WHERE ${s}`, ...a)!.n;
    return {
      shows: all(`SELECT s.*, (SELECT COUNT(*) FROM eps e LEFT JOIN marks m ON m.ep=e.id WHERE e.show=s.id AND ${NEW}) AS n FROM shows s WHERE follow=1 OR fav=1 ORDER BY title COLLATE NOCASE`, since()).map(show),
      queue: all(`${EP} WHERE q.n IS NOT NULL ORDER BY q.n`).map(ep), now: cur ? all(`${EP} WHERE e.id=?`, cur).map(ep)[0] || null : null,
      reading: one('SELECT COUNT(*) AS n FROM shows WHERE follow=1 AND checked=0')!.n, rate: Number(one('SELECT v FROM kv WHERE k=?', 'rate')?.v) || 1, counts: { new: n(NEW, since()), on: n('m.pos>0 AND m.played=0'), fav: n('m.fav=1') },
    };
  }
  function list(k: string, id: string) {
    if (k === 'on') return all(`${EP} WHERE m.pos>0 AND m.played=0 ORDER BY m.at DESC LIMIT 100`).map(ep);
    if (k === 'fav') return all(`${EP} WHERE m.fav=1 ORDER BY m.at DESC LIMIT 500`).map(ep);
    if (k === 'vid') return all(`${EP} WHERE s.follow=1 AND e.video<>'' ORDER BY e.date DESC LIMIT 24`).map((r) => ({ ...ep(r), big: signer.img(r.art || r.sart, 320) }));
    if (k === 'show') return all(`${EP} WHERE e.show=? ORDER BY e.date DESC`, id).map(ep);
    return all(`${EP} WHERE ${NEW} ORDER BY e.date DESC LIMIT 200`, since()).map(ep);
  }
  const big = (r: Row) => ({ ...ep(r), big: signer.img(r.art || r.sart, 320) });
  const followed = () => new Set(all('SELECT id FROM shows WHERE follow=1').map((r) => r.id as string));
  /** The start of the show notes, without addresses and adverts. */
  const gist = (s: string) => s.split('\n').map((x) => x.trim()).filter((x) => x.length > 50 && !/https?:|sponsor|discount|% off|promo code/i.test(x)).slice(0, 2).join(' ').slice(0, 320);
  /** Listen's Home: one new episode per show, what you started, and five shows you do not follow, other ones each day. */
  function front() {
    const by = new Map<string, Row & { more: number }>(), fresh = all(`${EP} WHERE ${NEW} AND COALESCE(m.pos,0)=0 ORDER BY e.date DESC LIMIT 200`, since());
    for (const r of fresh) { const had = by.get(r.show); if (had) had.more++; else by.set(r.show, { ...r, more: 0 }); }
    const mine = followed(), day = new Date().toISOString().slice(0, 10), order = (s: string) => idOf(day + s);
    const pool = OFFERS.map((g) => g[1].filter((s) => !mine.has(s.id)).sort((a, b) => (order(a.id) < order(b.id) ? -1 : 1))[0]).filter(Boolean).sort((a, b) => (order(a.topic) < order(b.topic) ? -1 : 1));
    return {
      at: one('SELECT MAX(checked) AS at FROM shows WHERE follow=1')?.at || 0, ids: fresh.map((r) => r.id),
      just: [...by.values()].slice(0, 7).map((r, i) => ({ ...big(r), more: r.more, about: i ? '' : gist(one('SELECT about FROM eps WHERE id=?', r.id)?.about || '') })),
      on: all(`${EP} WHERE m.pos>0 AND m.played=0 ORDER BY m.at DESC LIMIT 3`).map(big),
      daily: pool.slice(0, 5).map((s) => ({ id: s.id, url: s.url, title: s.title, topic: s.topic, art: signer.img(s.art, 320) })),
    };
  }
  /** The newest YouTube videos of followed shows, as links. */
  const tube = () => { const mine = followed(); return all("SELECT k, v FROM kv WHERE k LIKE 'yt:%'").filter((r) => mine.has(r.k.slice(3))).flatMap((r) => { const by = one('SELECT title FROM shows WHERE id=?', r.k.slice(3))!.title; return (JSON.parse(r.v) as Row[]).map((v) => ({ ...v, by, art: signer.img(v.art, 320) }) as Row); }).sort((a, b) => b.date - a.date).slice(0, 12); };
  /** The episode with this public ID, when this node knows it. */
  const byGuid = (guid: string) => all(`${EP} WHERE e.guid=? LIMIT 1`, guid).map(big)[0] || null;
  /** For News (ADR-0020): the newest episodes of these shows, one each, and whether a show is followed. */
  const latest = (ids: string[], days = 7) => ids.flatMap((id) => all(`${EP} WHERE s.follow=1 AND e.show=? AND e.date>? ORDER BY e.date DESC LIMIT 1`, id, now() - days * DAY).map(ep)).sort((a, b) => b.date - a.date);
  const follows = (id: string) => !!one('SELECT follow FROM shows WHERE id=?', id)?.follow;
  /** Everything on offer in Discover. */
  const offers = () => ({ topics: OFFERS.map(([topic, l]) => [topic, l.map((s) => ({ id: s.id, url: s.url, title: s.title, by: s.by, art: signer.img(s.art, 320), video: s.video, sats: s.sats }))]) });
  /** What a comment or a payment for an episode needs (podtalk.ts). */
  function about(id: unknown) {
    const r = ID.test(String(id)) && one('SELECT e.title, e.guid, e.link, e.show, e.value, s.title AS by, s.value AS sv FROM eps e JOIN shows s ON s.id=e.show WHERE e.id=?', id);
    if (!r) throw new FetchError('episode not found', 404);
    return { title: r.title as string, by: r.by as string, guid: r.guid as string, link: r.link as string, show: r.show as string, pay: payees(r.value || r.sv) };
  }
  /** One episode with what is needed to play it. */
  function full(id: string) {
    const r = one(`${EP} WHERE e.id=?`, id), e = one('SELECT * FROM eps WHERE id=?', id);
    if (!r || !e) throw new FetchError('episode not found', 404);
    return { ...ep(r), big: signer.img(r.art || r.sart, 640), src: signer.media(e.audio), vid: signer.media(e.video), about: e.about, link: e.link, ch: !!e.chapters, tr: !!e.transcript, guid: e.guid, left: about(id).pay?.left || null, eps: one('SELECT COUNT(*) AS n FROM eps WHERE show=?', r.show)!.n, s: show(one('SELECT * FROM shows WHERE id=?', r.show)!) };
  }
  const kept = async (key: string, make: () => Promise<unknown>) => {
    const hit = await cache.get(key);
    if (hit) return JSON.parse(hit.toString());
    const v = await make(); await cache.put(key, Buffer.from(JSON.stringify(v))); return v;
  };
  const fileOf = (id: string, col: 'chapters' | 'transcript') => { const u = one(`SELECT ${col} AS u FROM eps WHERE id=?`, id)?.u; if (!u) throw new FetchError('this episode has none', 404); return u as string; };
  const chapters = (id: string) => { const u = fileOf(id, 'chapters'); return kept('podch|' + u, async () => {
    const j = JSON.parse((await read(u, { cap: 2 * 1024 * 1024 })).body.toString('utf8'));
    return (Array.isArray(j?.chapters) ? j.chapters : []).filter((c: Row) => c && c.toc !== false && Number(c.startTime) >= 0 && c.title).slice(0, 200).map((c: Row) => [Math.floor(Number(c.startTime)), line(String(c.title), 200)]);
  }); };
  const transcript = (id: string) => { const u = fileOf(id, 'transcript'); return kept('podtr|' + u, async () => parseCaptions((await read(u, { cap: 4 * 1024 * 1024 })).body.toString('utf8'))); };

  /** The show, title and picture of an episode page on Fountain or OnlyBoosts, for episodes of shows this node does not read. */
  const linked = async (url: string) => {
    if (!/^https:\/\/(fountain\.fm|onlyboosts\.social)\/episode\/[\w%.:-]+$/.test(url)) return null;
    const c = await kept('podln|' + url, async () => {
      const m: Record<string, string> = {}; for (const a of tags((await read(url, { cap: 3 * 1024 * 1024 })).body.toString('utf8'), 'meta')) if (a.property) m[a.property] ??= a.content || '';
      const t = m['og:title'] || '', f = t.split(' \u2022 '), o = /^(.*) \u2014 (.*) \| OnlyBoosts$/.exec(t);
      return { show: line(o ? o[2] : f.length > 2 ? f[0] : '', 200), title: line(o ? o[1] : f.length > 2 ? f.slice(1, -1).join(' \u2022 ') : '', 300), art: secure(m['og:image'] || '') };
    });
    return c.title ? { url, show: c.show as string, title: c.title as string, art: signer.img(c.art, 320) } : null;
  };

  /** Adds a show by its feed address, reading it once so a wrong address says so. */
  async function add(raw: unknown) {
    const url = secure(String(raw || ''));
    if (!url) throw new FetchError('that is not a feed address', 400);
    const id = idOf(url), had = one('SELECT checked FROM shows WHERE id=?', id);
    if (!had) run('INSERT INTO shows(id,url,title) VALUES(?,?,?)', id, url, new URL(url).hostname);
    if (!had?.checked || had.checked < now() - 3500) try { await refresh(id); } catch (e) { if (!had) run('DELETE FROM shows WHERE id=?', id); throw e.status ? e : new FetchError(e.message); }
    return id;
  }
  async function find(q: string) {
    const out = (s: Row) => ({ url: s.url, id: s.id, title: s.title, by: s.author || '', n: s.n, art: signer.img(s.art, 320) });
    if (/^(https?|feed|podcast):\/\//i.test(q)) { const id = await add(q); return { found: [out(one('SELECT *, (SELECT COUNT(*) FROM eps WHERE show=shows.id) AS n FROM shows WHERE id=?', id)!)] }; }
    const j = JSON.parse((await read('https://api.podcastindex.org/search?term=' + encodeURIComponent(q.slice(0, 100)), { cap: 2 * 1024 * 1024, accept: 'application/json' })).body.toString('utf8'));
    const found = (Array.isArray(j?.results) ? j.results : []).filter((r: Row) => secure(r.feedUrl) && r.collectionName).slice(0, 30).map((r: Row) => ({ url: secure(r.feedUrl), id: idOf(secure(r.feedUrl)), title: line(String(r.collectionName), 200), author: line(String(r.artistName || ''), 120), n: Number(r.trackCount) || 0, art: secure(r.artworkUrl600) }));
    if (known.size > 2000) for (const k of [...known.keys()].slice(200, 1200)) known.delete(k);
    for (const s of found) if (!known.has(s.id)) known.set(s.id, { url: s.url, title: s.title, art: s.art });
    return { found: found.map(out) };
  }

  async function view(p: URLSearchParams): Promise<unknown> {
    const k = p.get('k') || '', id = p.get('id') || '';
    if (id && !ID.test(id)) throw new FetchError('bad id', 400);
    if (k === 'home') return home();
    if (k === 'front') return front();
    if (k === 'vid') return { eps: list(k, id), yt: tube() };
    if (k === 'offers') return offers();
    if (k === 'ep') return full(id);
    if (k === 'ch') return chapters(id);
    if (k === 'tr') return transcript(id);
    if (k === 'find') return find((p.get('q') || '').trim());
    if (k === 'show') { const s = one('SELECT * FROM shows WHERE id=?', id); if (!s) throw new FetchError('show not found', 404); return { show: { ...show(s), about: s.about, author: s.author, big: signer.img(s.art, 320) }, eps: list(k, id) }; }
    return { eps: list(k, id) };
  }
  const mark = (id: string, set: string, ...a: any[]) => { run('INSERT OR IGNORE INTO marks(ep) VALUES(?)', id); run(`UPDATE marks SET ${set} WHERE ep=?`, ...a, id); };
  /** One change; the answer is the new state of the shelf. */
  async function act(b: Row) {
    const id = String(b?.id || ''), on = b?.on === true, op = String(b?.op || '');
    const isEp = () => { if (!ID.test(id) || !one('SELECT id FROM eps WHERE id=?', id)) throw new FetchError('episode not found', 404); };
    if (op === 'follow') {
      const url = secure(String(b.url || '')), k = url && known.get(idOf(url));
      if (k && on && !one('SELECT id FROM shows WHERE id=?', idOf(url))) { run('INSERT INTO shows(id,url,title,art,topic) VALUES(?,?,?,?,?)', idOf(url), url, k.title, k.art, k.topic || ''); refresh(idOf(url)).catch((e) => log('podcast', url, e.message)); }
      const s = k ? idOf(url) : b.url ? await add(b.url) : id; if (!one('SELECT id FROM shows WHERE id=?', s)) throw new FetchError('show not found', 404); run('UPDATE shows SET follow=? WHERE id=?', on ? 1 : 0, s); if (on) videos(s).catch((e) => log('podcast videos', e.message)); }
    else if (op === 'favshow') run('UPDATE shows SET fav=? WHERE id=?', on ? 1 : 0, id);
    else if (op === 'fav') { isEp(); mark(id, 'fav=?, at=CASE WHEN at=0 THEN ? ELSE at END', on ? 1 : 0, now()); }
    else if (op === 'played') { isEp(); mark(id, 'played=?, pos=0, at=?', on ? 1 : 0, now()); if (on) run('DELETE FROM queue WHERE ep=?', id); }
    else if (op === 'place') { isEp(); const pos = Math.max(0, Math.floor(Number(b.pos)) || 0), dur = Math.max(0, Math.floor(Number(b.dur)) || 0); mark(id, 'pos=?, dur=?, played=0, at=?', pos, dur, now()); return { ok: true }; }
    else if (op === 'play') { isEp(); run('DELETE FROM queue WHERE ep=?', id); run('INSERT OR REPLACE INTO kv VALUES(?,?)', 'now', id); }
    else if (op === 'stop') run('DELETE FROM kv WHERE k=?', 'now');
    else if (op === 'queue') {
      const ids = Array.isArray(b.ids) ? b.ids.slice(0, 200).map(String) : [id];
      const playing = one('SELECT v FROM kv WHERE k=?', 'now')?.v; // already in the player
      together(() => { for (const x of ids) if (x !== playing && one('SELECT id FROM eps WHERE id=?', x)) run('INSERT OR REPLACE INTO queue VALUES(?,?)', x, one(`SELECT ${b.next === true ? 'MIN(n)-1' : 'MAX(n)+1'} AS n FROM queue WHERE ep<>?`, x)?.n ?? 0); });
    }
    else if (op === 'unqueue') run('DELETE FROM queue WHERE ep=?', id);
    else if (op === 'order' && Array.isArray(b.ids)) together(() => b.ids.slice(0, 2000).forEach((x: unknown, i: number) => run('UPDATE queue SET n=? WHERE ep=?', i, String(x))));
    else if (op === 'clear') run('DELETE FROM queue');
    else if (op === 'rate') run('INSERT OR REPLACE INTO kv VALUES(?,?)', 'rate', String(Math.min(3, Math.max(0.5, Number(b.v) || 1))));
    else if (op === 'opml') {
      const found = tags(String(b.text || ''), 'outline').map((a) => ({ url: secure(a.xmlurl || ''), title: line(a.text || a.title || '', 200) })).filter((x) => x.url).slice(0, 500);
      if (!found.length) throw new FetchError('no shows found in that file', 422);
      together(() => found.forEach((x) => { run('INSERT OR IGNORE INTO shows(id,url,title) VALUES(?,?,?)', idOf(x.url), x.url, x.title || new URL(x.url).hostname); run('UPDATE shows SET follow=1 WHERE id=?', idOf(x.url)); }));
      tick().catch((e) => log('podcast', e.message));
      return { ...home(), added: found.length };
    } else throw new FetchError('unknown action', 400);
    return home();
  }
  return { view, act, tick, about, latest, follows, byGuid, linked, close: () => db.close() };
}
