// news.ts — a front page made from the owner's own sources (ADR-0020). Feeds
// and news sitemaps are read by this node and kept as headlines only: title,
// the publisher's own short description, picture address and link. Articles are
// read at the publisher. What is followed stays here. GPL-3.0-or-later.
import { DatabaseSync } from 'node:sqlite';
import { open, FetchError } from './safefetch.ts';
import { limit, parseOg } from './proxy.ts';
import { attrs, idOf, inner, line, now, secure, tags } from './podcasts.ts';
import type { makePodcasts } from './podcasts.ts';
import { ICONS, INFO, INTERESTS, LIST } from './newslist.ts';
import { findBlogs, findSites } from './blogs.ts';
import type { Listed, Sec } from './newslist.ts';
import type { Log, Signer } from './types.ts';

const DAY = 86400, HOUR = 3600, KEEP_DAYS = 7, SLOW_DAYS = 60, PER_FEED = 100, CAP = 8 * 1024 * 1024, EVERY = 14 * 60, SLOW = 3 * HOUR;
const KEY = /^[\w-]{1,40}$/, ID = /^[0-9a-f]{16}$/;
export const SECTIONS = ['bn', 'top', 'pods', 'circle', 'nat', 'world', 'business', 'tech', 'opinion', 'life'];
/** Off until the owner turns it on: this is a page for news. */
const QUIET = ['life'];

// ---- reading a feed ---------------------------------------------------------
/** The same story keeps one address: tracking marks and fragments are dropped. */
export function plainUrl(u: string) {
  try {
    const x = new URL(u); x.hash = '';
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|at_|ns_|traffic_|cmp$|ref$|src$|ftag|ito$|\.tsrc|partner|smid|syn-|rss$|xtor)/i.test(k)) x.searchParams.delete(k);
    return x.href;
  } catch { return ''; }
}
/** A byline that says a machine wrote it: "AI Editorial Desk", "Decrypt Agent". */
export const machine = (by: string) => /\b(A\.?I\.?|chat ?gpt|gpt-?\d|robots?|bots?|automated|auto-generated|machine)\b|\bagents?$/i.test(by) && !/\b(special|foreign|news) agents?$/i.test(by);
export interface Item { url: string; title: string; about: string; img: string; date: number; by: string; cats: string; audio: boolean }
const when = (s: string) => { const t = Math.floor(Date.parse(s.trim().replace(/\bBST\b/, '+0100')) / 1000); return Number.isFinite(t) ? t : 0; };
const PIC = /\.(jpe?g|png|webp|gif|avif)(\?|$)/i;
function picture(x: string) {
  const all = [...tags(x, 'media:content'), ...tags(x, 'media:thumbnail'), ...tags(x, 'enclosure')].filter((a) => a.url && (/^image/.test(a.type || a.medium || '') || (!/^(audio|video)/.test(a.type || a.medium || '') && (PIC.test(a.url) || !a.type))));
  const best = all.sort((a, b) => (Number(b.width) || 0) - (Number(a.width) || 0)).find((a) => (Number(a.width) || 999) >= 200) || all[0];
  if (best) return secure(best.url.replace(/^(https:\/\/ichef\.bbci\.co\.uk\/[\w/]*?\/)240\//, '$1976/')); // the BBC's feed links its smallest size
  const site = inner(x, 'image:loc') || inner(/<image[\s>][\s\S]*?<\/image>/i.exec(x)?.[0] || '', 'url');
  if (site) return secure(site);
  const im = tags(inner(x, 'content:encoded') || inner(x, 'content') || inner(x, 'description') || inner(x, 'summary'), 'img').find((a) => a.src && !(Number(a.width) < 100));
  return secure(im?.src || '');
}
/** RSS, RDF, Atom or a news sitemap. */
export function parseNews(xml: string): { title: string; items: Item[] } {
  const head = xml.slice(0, 5000), map = /<urlset[\s>]/i.test(head);
  if (!map && !/<(rss|rdf:rdf|feed)[\s>]/i.test(head)) throw new FetchError('that address is not a news feed', 422);
  const items: Item[] = [];
  for (const m of xml.matchAll(map ? /<url>[\s\S]*?<\/url>/gi : /<(item|entry)[\s>][\s\S]*?<\/\1>/gi)) {
    const x = m[0]; if (items.length >= 400) break;
    const link = map ? inner(x, 'loc') : inner(x, 'link').trim() || (tags(x, 'link').find((a) => !a.rel || a.rel === 'alternate') || {}).href || (/^https?:/.test(inner(x, 'guid')) ? inner(x, 'guid') : '');
    const url = plainUrl(secure(link)), title = line(inner(x, map ? 'news:title' : 'title'), 300);
    if (!url || !title) continue;
    const date = when(inner(x, 'pubDate') || inner(x, 'published') || inner(x, 'dc:date') || inner(x, 'news:publication_date') || inner(x, 'updated'));
    const about = line(inner(x, 'description') || inner(x, 'summary') || inner(x, 'content') || inner(x, 'content:encoded'), 420).replace(/\s*(Continue reading|Read more|The post .{1,200} appeared first on)\b.*$/i, '');
    const cats = [...x.matchAll(/<(?:category|dc:subject|media:keywords|news:keywords)[^>]*?(?:\sterm="([^"]*)")?[^>]*>([^<]*(?:<!\[CDATA\[[\s\S]*?\]\]>)?)/gi)].map((c) => line(c[1] || c[2].replace(/<!\[CDATA\[|\]\]>/g, ''), 60)).filter(Boolean).slice(0, 12).join('|');
    items.push({ url, title, about: about === title ? '' : about, img: picture(x), date: Math.min(now(), date), by: line(inner(x, 'dc:creator') || inner(inner(x, 'author') || '', 'name') || inner(x, 'author'), 120).replace(/^\S+@\S+\s*\((.*)\)$/, '$1'), cats, audio: tags(x, 'enclosure').some((a) => /^audio/.test(a.type || '')) });
  }
  const at = xml.search(/<(item|entry|url)[\s>]/i), top = (at < 0 ? xml : xml.slice(0, at)).replace(/<image[\s>][\s\S]*?<\/image>/gi, '');
  return { title: line(map ? inner(xml.slice(0, 20000), 'news:name') : inner(top, 'title'), 120), items };
}

// ---- where a story belongs ----------------------------------------------------
const BTC = /\b(bitcoin\w*|btc|satoshi nakamoto|lightning network|cashu|taproot)\b/i, NOSTR = /\bnostr\w*\b/i;
const LIFE = /\/(sports?|football|cricket|soccer|nfl|nba|golf|tennis|rugby|lifeandstyle|lifestyle|life-style|style|food|recipes?|fashion|beauty|tv-and-radio|television|music|movies?|film|stage|books|artanddesign|culture|entertainment|showbiz|celebrity|celebrities|games?|gaming|crosswords|puzzles|horoscopes?|travel|shopping|cnn-underscored|thefilter|deporte|esportes?|gente|obituaries)\//;
const PATHS: [Sec, RegExp][] = [
  ['opinion', /\/(opinions?|commentisfree|comment|columnists?|columns|views|editorials?|analysis|debate)\//],
  ['business', /\/(business|money|economy|economics|markets?|finance|companies|personal-finance|investing)\//],
  ['tech', /\/(tech|technology|science|science_and_environment|innovation|gadgets|ai)\//],
  ['world', /\/(world|international|global|europe|asia|africa|middle-?east|americas?|china|russia|us-canada|world-news|global-development|internacional|mundo)[/-]/],
  ['nat', /\/(uk|uk-news|us|us-news|usa|politics|nation|national|england|scotland|wales|society|law|crime|india|education)\//],
];
const CATS: [Sec, RegExp][] = [['opinion', /^(opinion|comment|commentary|columns?|editorial)$/i], ['business', /^(business|economy|economics|markets|finance|money|companies)$/i], ['tech', /^(tech|technology|science|artificial intelligence|ai|gadgets)$/i], ['world', /^(world|world news|international|foreign policy|middle east|europe|asia|africa)$/i], ['nat', /^(uk|uk news|us|us news|politics|national)$/i]];
/** The publisher's own topic feed first, then the story's address, then its labels. */
export function sectionOf(it: Pick<Item, 'url' | 'title' | 'about' | 'cats'>, feed: Sec, kind = ''): Sec {
  if (feed === 'nostr' || (NOSTR.test(it.title) && feed !== 'opinion')) return 'nostr';
  if (feed === 'bitcoin' || BTC.test(it.title) || (kind === 'b' && BTC.test(it.about))) return 'bitcoin';
  const p = it.url.replace(/^https:\/\/[^/]+/, '').toLowerCase(), find = (l: [Sec, RegExp][], t: string) => l.find(([, r]) => r.test(t))?.[0];
  if (find(PATHS.slice(0, 1), p)) return 'opinion';
  if (LIFE.test(p)) return 'life';
  if (feed) return feed;
  const byPath = find(PATHS, p); if (byPath) return byPath;
  for (const c of it.cats.split('|')) { const f = find(CATS, c.trim()); if (f) return f; }
  return 'nat';
}
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole words, any alphabet, in the headline, description or labels. */
const wordRx = (words: string[]) => words.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'iu') : null;
export function wanted(it: Pick<Item, 'title' | 'about' | 'cats'>, filter: string) {
  if (!filter) return true;
  const t = `${it.title} | ${it.about} | ${it.cats}`, ws = filter.split(',').map((w) => w.trim()).filter(Boolean);
  if (ws.includes('bn') && (BTC.test(t) || NOSTR.test(t))) return true;
  return !!wordRx(ws.filter((w) => w !== 'bn'))?.test(t);
}
const cleanWords = (s: unknown) => [...new Set(String(s || '').split(/[,\n]/).map((w) => w.replace(/\s+/g, ' ').trim().slice(0, 40)).filter((w) => w.length > 1))].slice(0, 40).join(', ');

// ---- one story, several outlets -------------------------------------------------
const STOP = new Set('about after again against ahead amid also and are back been before being but can could did does down during ever first for from gets has have her here his how into its just last latest live make more most much near new news not now off one only our out over own report reports said says see set she should some still take than that the their them then there these they this those three through time two under until update video was watch way week were what when where which while who why will with would year years you your day days today man woman people'.split(' '));
export const marks = (t: string) => new Set(t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]s\b/g, '').replace(/[\u2018\u2019'.]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w) && !/^(19|20)\d\d$/.test(w)).map((w) => w.length > 4 ? w.replace(/(ies|es|ed|ing|s)$/, '') : w));
interface Row extends Record<string, any> { id: string }
/** Strict on purpose: two stories are better than one wrong group. A headline joins by matching the group's first one; then a
 * group joins a bigger one only when at least two pairs of headlines match. A Bitcoin story never joins one that is not. */
export function group(rows: Row[]) {
  const M = rows.map((r) => marks(r.title)), coin = rows.map((r) => BTC.test(r.title + ' ' + (r.about || ''))), df = new Map<string, number>();
  for (const s of M) for (const w of s) df.set(w, (df.get(w) || 0) + 1);
  const N = Math.max(rows.length, 50), idf = (w: string) => Math.log(N / (df.get(w) || 1)), size = M.map((s) => Math.sqrt([...s].reduce((a, w) => a + idf(w) ** 2, 0)) || 1);
  /** How alike two headlines are, or 0 when that is not enough. */
  const like = (i: number, j: number) => {
    if (coin[i] !== coin[j] || Math.abs(rows[i].date - rows[j].date) > 36 * HOUR) return 0;
    const both = [...M[i]].filter((w) => M[j].has(w)); if (both.length < 3) return 0;
    const sim = both.reduce((a, w) => a + idf(w) ** 2, 0) / (size[i] * size[j]);
    return sim >= (both.length > 3 ? 0.42 : 0.5) ? sim : 0;
  };
  const at = new Map<string, number[]>(), out: number[][] = [];
  const near = (i: number, at: Map<string, number[]>) => { const o = new Set<number>(); for (const w of M[i]) if ((df.get(w) || 0) < 60) for (const g of at.get(w) || []) o.add(g); return o; };
  const note = (i: number, g: number, at: Map<string, number[]>) => { for (const w of M[i]) { const a = at.get(w); if (a) a.push(g); else at.set(w, [g]); } };
  rows.forEach((r, i) => {
    let best = -1, top = 0;
    for (const g of near(i, at)) { const sim = out[g].some((x) => rows[x].src === r.src) ? 0 : like(i, out[g][0]); if (sim > top) { top = sim; best = g; } }
    if (best >= 0) { out[best].push(i); return; }
    note(i, out.length, at); out.push([i]);
  });
  const all = new Map<string, number[]>(); out.forEach((g, n) => g.forEach((i) => note(i, n, all)));
  const order = out.map((_, n) => n).sort((a, b) => out[a].length - out[b].length || b - a);
  for (const n of order) {
    const pairs = new Map<number, number>();
    for (const i of out[n]) for (const g of near(i, all)) if (g !== n && out[g].length >= Math.max(2, out[n].length)) for (const j of out[g]) if (like(i, j)) pairs.set(g, (pairs.get(g) || 0) + 1);
    const to = [...pairs].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1])[0];
    if (to) { for (const i of out[n]) note(i, to[0], all); out[to[0]].push(...out[n]); out[n] = []; }
  }
  return out.filter((g) => g.length).map((g) => g.map((i) => rows[i]));
}

// ---- the desk -------------------------------------------------------------------
interface Deps { file: string; signer: Signer; pods: Pick<ReturnType<typeof makePodcasts>, 'act' | 'latest' | 'follows'>; log?: Log; get?: typeof open; list?: Listed[] }
interface Src { g?: string; slow?: boolean; id: string; name: string; kind: string; x?: string; c: string; site: string; feeds: [Sec, string][]; bn?: string[]; own?: RegExp; icon?: string; about?: string; follow: boolean; filter: string; mine: boolean; ok: number; checked: number; error: string | null }

export function makeNews({ file, signer, pods, log = () => {}, get = open, list = LIST }: Deps) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS src(id TEXT PRIMARY KEY, name TEXT, kind TEXT, site TEXT, url TEXT, follow INT DEFAULT 0, filter TEXT DEFAULT '', at INT DEFAULT 0, icon TEXT);
    CREATE TABLE IF NOT EXISTS feeds(url TEXT PRIMARY KEY, src TEXT, etag TEXT, modified TEXT, checked INT DEFAULT 0, ok INT DEFAULT 0, error TEXT);
    CREATE TABLE IF NOT EXISTS items(id TEXT, src TEXT, url TEXT, title TEXT, about TEXT, img TEXT, date INT, sec TEXT, by TEXT, cats TEXT, n INT, own INT DEFAULT 0, PRIMARY KEY(id, src)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS items_date ON items(src, date DESC);
    CREATE TABLE IF NOT EXISTS saved(id TEXT PRIMARY KEY, at INT, story TEXT);
    CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);`);
  if (!db.prepare('PRAGMA table_info(src)').all().some((c: any) => c.name === 'about')) db.exec('ALTER TABLE src ADD COLUMN about TEXT');
  const Q = new Map<string, ReturnType<typeof db.prepare>>();
  const sql = (s: string) => { let q = Q.get(s); if (!q) Q.set(s, q = db.prepare(s)); return q; };
  const all = (s: string, ...a: any[]) => sql(s).all(...a) as Row[], one = (s: string, ...a: any[]) => sql(s).get(...a) as Row | undefined, run = (s: string, ...a: any[]) => { sql(s).run(...a); };
  const together = (f: () => void) => { db.exec('BEGIN'); try { f(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const reading = limit(4), byKey = new Map(list.map((l) => [l.key, l]));
  let memo: { stories: Story[]; at: number } | null = null;
  const stale = () => { memo = null; };

  // ---- what is followed ----
  interface Prefs { order: string[]; off: string[]; mute: string; home: string }
  function prefs(): Prefs {
    let p: any = {}; try { p = JSON.parse(one('SELECT v FROM kv WHERE k=?', 'prefs')?.v || '{}'); } catch {}
    const order = (Array.isArray(p.order) ? p.order : []).filter((k: string) => SECTIONS.includes(k));
    return { order: [...new Set<string>([...order, ...SECTIONS])], off: (Array.isArray(p.off) ? p.off : QUIET).filter((k: string) => SECTIONS.includes(k)), mute: String(p.mute || ''), home: /^[A-Z]{2}$/.test(p.home || '') ? p.home : 'UK' };
  }
  /** False until the owner has answered the interest picker, or followed something by hand. */
  const started = () => !!(one('SELECT v FROM kv WHERE k=?', 'started') || one('SELECT id FROM src WHERE follow=1'));
  /** Skipping the interest picker starts with a spread of sources, so the page is never empty. Podcasts are left to the owner: they also show in Listen. */
  function start() {
    if (started()) return;
    together(() => { for (const l of list) if (l.on && l.kind !== 'c') run('INSERT OR IGNORE INTO src(id,follow,filter,at) VALUES(?,1,?,?)', l.key, l.only ? 'bn' : '', now()); run('INSERT INTO kv VALUES(?,?)', 'started', String(now())); });
  }
  function sources(): Src[] {
    const rows = new Map(all('SELECT * FROM src').map((r) => [r.id, r])), state = new Map<string, Row>();
    for (const f of all('SELECT src, MAX(checked) AS checked, MAX(ok) AS ok, MAX(error) AS error FROM feeds GROUP BY src')) state.set(f.src, f);
    const put = (l: Omit<Src, 'follow' | 'filter' | 'mine' | 'ok' | 'checked' | 'error'>, r: Row | undefined, only: boolean, mine: boolean): Src => {
      const f = state.get(l.id), pod = l.kind === 'c';
      return { ...l, follow: pod ? pods.follows(idOf(l.feeds[0][1])) : !!r?.follow, filter: r ? r.filter || '' : only ? 'bn' : '', mine, ok: f?.ok || 0, checked: f?.checked || 0, error: f?.error || null };
    };
    const out = list.map((l) => put({ id: l.key, name: l.name, kind: l.kind, x: l.x, c: l.c, site: l.site, feeds: l.feeds, bn: l.bn, own: l.own, g: l.g, slow: l.slow, icon: ICONS[l.key] }, rows.get(l.key), !!l.only, false));
    for (const r of rows.values()) if (r.url) out.push(put({ id: r.id, name: r.name, kind: r.kind, c: '', site: r.site, feeds: [['', r.url]], icon: r.icon || '', about: r.about || '' }, r, false, true));
    return out;
  }
  const feedsOf = (s: Src): [Sec, string][] => s.bn && s.filter === 'bn' ? s.bn.map((u) => ['business', u]) : s.feeds;

  // ---- reading ----
  async function download(url: string, f?: Row) {
    const { res, url: end } = await get(url, { accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml,*/*', timeout: 15000, maxRedirects: 6, headers: { ...(f?.etag ? { 'if-none-match': f.etag } : {}), ...(f?.modified ? { 'if-modified-since': f.modified } : {}) } });
    if (res.statusCode === 304) { res.resume(); return null; }
    if (res.statusCode !== 200) { res.resume(); throw new FetchError(`the site answered ${res.statusCode}`); }
    const parts: Buffer[] = []; let n = 0;
    const stop = setTimeout(() => res.destroy(new FetchError('the feed took too long', 504)), 40000);
    try { for await (const c of res) { n += c.length; if (n > CAP) { res.destroy(); throw new FetchError('the feed is too large', 413); } parts.push(c); } } finally { clearTimeout(stop); }
    const raw = Buffer.concat(parts), code = /charset=["']?([\w-]+)/i.exec(String(res.headers['content-type'] || ''))?.[1] || /<\?xml[^>]*encoding=["']([\w-]+)/i.exec(raw.subarray(0, 200).toString('latin1'))?.[1] || 'utf-8';
    let text; try { text = new TextDecoder(code).decode(raw); } catch { text = raw.toString('utf8'); }
    return { text, url: end || url, etag: String(res.headers.etag || '') || null, modified: String(res.headers['last-modified'] || '') || null };
  }
  /** Slow or filtered sources keep more days, or their few stories would be gone before they are seen. */
  const days = (s: Pick<Src, 'kind' | 'filter' | 'slow'>) => (s.slow || s.kind === 'b' || s.kind === 'n' || s.filter ? SLOW_DAYS : KEEP_DAYS) * DAY;
  function store(s: Pick<Src, 'id' | 'own' | 'kind' | 'filter' | 'slow'>, sec: Sec, items: Item[]) {
    const old = now() - days(s);
    items.filter((it) => it.date > old && !machine(it.by) && (!s.own || s.own.test(it.url))).slice(0, PER_FEED).forEach((it, n) => {
      const id = idOf(it.url), had = one('SELECT sec, own, n FROM items WHERE id=? AND src=?', id, s.id), topic = sectionOf(it, sec, s.kind);
      // A story in both the main feed and a topic feed keeps the topic, and its place in the main feed.
      const keep = had && had.own && !sec;
      run('INSERT OR REPLACE INTO items VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, s.id, it.url, it.title, it.about, it.img, it.date, keep ? had.sec : topic, machine(it.by) ? '' : it.by, it.cats, sec ? had?.n ?? 99 : n, sec || (had && had.own) ? 1 : 0);
    });
  }
  const readFeed = (s: Src, sec: Sec, url: string) => reading(async () => {
    const f = one('SELECT * FROM feeds WHERE url=?', url);
    try {
      const d = await download(url, f);
      together(() => {
        if (d) { const got = parseNews(d.text); store(s, sec, got.items); if (!got.items.length) throw new FetchError('the feed is empty', 422); }
        run('INSERT OR REPLACE INTO feeds VALUES(?,?,?,?,?,?,NULL)', url, s.id, d ? d.etag : f?.etag ?? null, d ? d.modified : f?.modified ?? null, now(), now());
      });
      stale();
    } catch (e) { run('INSERT OR REPLACE INTO feeds VALUES(?,?,?,?,?,?,?)', url, s.id, f?.etag ?? null, f?.modified ?? null, now(), f?.ok || 0, String(e.message).slice(0, 160)); log('news', url, e.message); }
  });
  let going: Promise<void> | null = null;
  /** Followed sources whose feed is due. A source that keeps failing is asked less often. */
  function tick() {
    return going || (going = (async () => {
      const seen = new Map(all('SELECT url, checked, ok, error FROM feeds').map((r) => [r.url, r]));
      const due = sources().filter((s) => s.follow && s.kind !== 'c').flatMap((s) => feedsOf(s).filter(([, u]) => { const f = seen.get(u); return !f || f.checked < now() - (f.error && f.ok < now() - DAY ? SLOW : EVERY); }).map(([sec, u]) => readFeed(s, sec, u)));
      await Promise.all(due);
      if (due.length) { run('DELETE FROM items WHERE date<? AND src NOT IN (SELECT id FROM src WHERE follow=1)', now() - DAY); for (const s of sources()) run('DELETE FROM items WHERE src=? AND date<?', s.id, now() - days(s)); }
    })().finally(() => { going = null; }));
  }

  // ---- the page ----
  interface Story { id: string; t: string; d: string; u: string; sig: string; s: string; at: number; by: string; i: string | null; i2: string | null; sec: string; n: { s: string; t: string; u: string; at: number }[]; score: number }
  const ENG = /^[\x00-\u024f\u2000-\u20ff]*$/;
  /** One story from every outlet's row about it. */
  function tell(g: Row[], land: (src: string) => string, home: string): Story {
    // Main-feed place and a picture make the better face for a story; the newest wins a tie.
    const face = [...g].sort((a, b) => (b.img ? 1 : 0) - (a.img ? 1 : 0) || (b.about ? 1 : 0) - (a.about ? 1 : 0) || a.n - b.n || b.date - a.date)[0], hrs = (now() - g[0].date) / HOUR;
    const secs = g.map((r) => r.sec === 'nat' && land(r.src) !== home ? 'world' : r.sec), pick = secs.includes('nostr') ? 'nostr' : secs.includes('bitcoin') ? 'bitcoin' : secs[g.indexOf(face)];
    const others = g.filter((r, i) => r.src !== face.src && g.findIndex((x) => x.src === r.src) === i), place = Math.min(...g.map((r) => r.n)), score = (1 + 1.3 * Math.min(6, others.length) + (place < 12 ? 1.2 - place / 12 : 0) + (face.img ? 0.3 : 0) + (BTC.test(face.title) || NOSTR.test(face.title) ? 0.8 : 0)) / (1 + hrs / (pick === 'bitcoin' || pick === 'nostr' ? 30 : 9)) ** 1.4;
    return { id: face.id, t: face.title, d: face.about, u: face.url, sig: signer.link(face.url), s: face.src, at: face.date, by: face.by, i: signer.img(face.img, 640), i2: signer.img(face.img, 1080), sec: pick, n: others.map((r) => ({ s: r.src, t: r.title, u: r.url, at: r.date })), score: ENG.test(face.title) ? score : score * 0.9 };
  }
  function build(): Story[] {
    if (memo && now() - memo.at < 300) return memo.stories;
    const S = new Map(sources().filter((s) => s.follow && s.kind !== 'c').map((s) => [s.id, s])), p = prefs(), mute = wordRx(p.mute.split(',').map((w) => w.trim()).filter(Boolean));
    const seen = new Set<string>(), rows: Row[] = [];
    for (const s of S.values()) for (const r of all('SELECT * FROM items WHERE src=? ORDER BY date DESC LIMIT 250', s.id)) {
      if (!wanted(r as any, s.filter) || mute?.test(`${r.title} ${r.about}`) || seen.has(r.src + r.title)) continue;
      seen.add(r.src + r.title); rows.push(r);
    }
    rows.sort((a, b) => b.date - a.date || a.n - b.n);
    const stories = group(rows).map((g) => tell(g, (id) => S.get(id)!.c, p.home));
    stories.sort((a, b) => b.score - a.score);
    memo = { stories, at: now() };
    return stories;
  }
  const slim = ({ score, i2, ...s }: Story) => s;
  const names = () => { const o: Record<string, any> = {}; for (const s of sources()) if (s.follow || s.mine) o[s.id] = { n: s.name, k: s.kind, i: signer.img(s.icon, 96) }; return o; };
  const savedIds = () => all('SELECT id FROM saved').map((r) => r.id);
  const base = () => ({ src: names(), saved: savedIds(), prefs: prefs(), busy: !!going });
  /** Everything the front page needs: sections are cut here so the answer stays small. */
  function front() {
    const P = prefs(), on = P.order.filter((k) => !P.off.includes(k)), st = build(), used = new Set<string>();
    const take = (l: Story[], n: number) => { const o: Story[] = [], per: Record<string, number> = {}; for (const s of l) { if (used.has(s.id) || (per[s.s] || 0) >= Math.ceil(n / 2)) continue; per[s.s] = (per[s.s] || 0) + 1; used.add(s.id); o.push(s); if (o.length === n) break; } return o; };
    const of = (k: string) => st.filter((s) => k === 'bn' ? s.sec === 'bitcoin' || s.sec === 'nostr' : s.sec === k);
    const beside = on.find((k) => !['top', 'pods', 'circle'].includes(k)), news = st.filter((s) => s.sec !== 'opinion' && s.sec !== 'life' && !(beside === 'bn' && (s.sec === 'bitcoin' || s.sec === 'nostr')) && s.sec !== beside);
    const lead = take([...news.filter((s) => s.i).slice(0, 1), ...news, ...st], 1)[0], cut: Record<string, any[]> = {};
    if (beside === 'bn') cut.bn = [...take(of('bitcoin'), 3), ...take(of('nostr'), 1)]; else if (beside) cut[beside] = take(of(beside), 4);
    if (on.includes('top')) cut.top = take(news, 4);
    for (const k of on) if (!cut[k] && !['top', 'pods', 'circle'].includes(k)) cut[k] = take(of(k), 4);
    return { ...base(), lead: lead ? { ...slim(lead), i: lead.i2 } : null, beside: beside || null, on, cut: Object.fromEntries(Object.entries(cut).map(([k, v]) => [k, v.map(slim)])), pods: podsNow(), count: sources().filter((s) => s.follow).length };
  }
  const podsNow = () => pods.latest(sources().filter((s) => s.kind === 'c' && s.follow).map((s) => idOf(s.feeds[0][1]))).slice(0, 12);
  const shown = (s: Src) => ({ id: s.id, n: s.name, k: s.kind, x: s.x || '', g: s.g || '', c: s.c, h: s.site, i: signer.img(s.icon, 96), f: s.follow, w: s.filter, m: s.mine, e: s.error && s.ok < now() - DAY ? s.error : null, ok: s.ok, l: all(`SELECT title,about,cats FROM items WHERE src=? ORDER BY date DESC LIMIT ${s.filter ? 150 : 1}`, s.id).find((x) => wanted({ title: x.title, about: x.about || '', cats: x.cats || '' }, s.filter))?.title || (s.follow && s.filter && s.ok ? 'No matching stories lately' : '') });
  /** One outlet: who it is, how often it publishes and its stories. One nobody follows is read when its page is opened, so there is something to judge it by. */
  async function source(id: string) {
    const s = sources().find((x) => x.id === id && x.kind !== 'c'); if (!s) throw new FetchError('source not found', 404);
    if (!s.follow) await Promise.all(feedsOf(s).filter(([, u]) => !one('SELECT url FROM feeds WHERE url=? AND checked>?', u, now() - EVERY)).map(([sec, u]) => readFeed(s, sec, u)));
    const mine = all('SELECT * FROM items WHERE src=? ORDER BY date DESC LIMIT 250', id).filter((r) => wanted(r as any, s.filter)), week = mine.filter((r) => r.date > now() - 7 * DAY);
    // A feed that only reaches back a day must not read as a quiet week, so this is a pace, not a count. With older stories held, the week is whole.
    const pace = week.length ? week.length / (mine.length > week.length ? 7 : Math.max(1, (now() - week[week.length - 1].date) / DAY)) : 0, home = prefs().home;
    // Its own words first, even when the front page tells the story with another outlet's.
    const told = s.follow ? build() : [], list = mine.slice(0, 60).map((r) => {
      const x = told.find((y) => y.u === r.url || y.n.some((z) => z.u === r.url));
      return { ...tell([r as any], () => s.c, home), n: x ? [{ s: x.s, t: x.t, u: x.u, at: x.at }, ...x.n].filter((z) => z.s !== id) : [] };
    });
    const b = base(), i = INFO[id];
    return { ...b, src: { ...b.src, [id]: { n: s.name, k: s.kind, i: signer.img(s.icon, 96) } }, list: list.map(slim), of: { ...shown(sources().find((x) => x.id === id)!), d: i?.d || s.about || '', y: i?.y || 0, o: i?.o || '', day: pace >= 1 ? Math.round(pace) : 0, wk: pace && pace < 1 ? week.length : 0, u: s.mine ? s.feeds[0][1] : '' } };
  }
  const settings = () => ({ list: sources().map(shown), prefs: prefs() });

  function view(q: URLSearchParams): unknown {
    const k = q.get('k') || '';
    if (k === 'pick') { const S = new Map(sources().map((s) => [s.id, s])); return { first: !started(), list: INTERESTS.map((i) => ({ ...i, s: i.s.flatMap((id) => S.get(id) || []).map(shown) })) }; }
    if (k === 'front') { if (!started()) return { first: true }; const r = front(); if (!one('SELECT url FROM feeds LIMIT 1')) { tick().catch((e) => log('news', e.message)); r.busy = true; } return r; }
    if (k === 'set') return settings();
    if (k === 'pods') return { ...base(), pods: podsNow() };
    if (k === 'saved') return { ...base(), list: all('SELECT story FROM saved ORDER BY at DESC LIMIT 300').map((r) => { const s = JSON.parse(r.story); return { ...s, i: signer.img(s.img, 640), sig: signer.link(s.u) }; }) };
    if (k === 'sec') { const s = q.get('s') || '', l = build().filter((x) => s === 'bn' ? x.sec === 'bitcoin' || x.sec === 'nostr' : x.sec === s); return { ...base(), list: l.sort((a, b) => b.score - a.score).slice(0, 60).map(slim) }; }
    if (k === 'src') return source(q.get('s') || '');
    if (k === 'find') { const ws = (q.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8); return { ...base(), list: ws.length ? build().filter((s) => { const t = `${s.t} ${s.d} ${s.n.map((x) => x.t).join(' ')} ${byKey.get(s.s)?.name || ''}`.toLowerCase(); return ws.every((w) => t.includes(w)); }).slice(0, 60).map(slim) : [] }; }
    if (k === 'blogs' || k === 'sites') {
      const bare = (u: string) => u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''), have = new Set(sources().flatMap((s) => s.feeds.map((f) => bare(f[1])))), w = (q.get('q') || '').trim().slice(0, 100), skip = (u: string) => have.has(bare(u)); if (!w) return { n: 0, list: [] };
      if (k === 'sites') return findSites(w, skip).then((l) => ({ n: l.length, list: l.map((s) => ({ ...s, i: signer.img(s.i, 96) })) }));
      return findBlogs(w, skip).then((r) => ({ n: r.n, list: r.list.map((b) => ({ n: b.name, u: b.url, h: host(b.url), d: b.about })) }));
    }
    if (k === 'opml') return opml();
    throw new FetchError('unknown page', 400);
  }

  // ---- changes ----
  const xe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const opml = () => `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>Hibiki news sources</title></head><body>\n${sources().filter((s) => s.follow).flatMap((s) => s.feeds.slice(0, 1).map(([, u]) => `<outline type="rss" text="${xe(s.name)}" title="${xe(s.name)}" xmlUrl="${xe(u)}"${s.site ? ` htmlUrl="https://${xe(s.site)}/"` : ''}/>`)).join('\n')}\n</body></opml>\n`;
  const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
  const known = (u: string) => list.find((l) => l.feeds.some((f) => f[1] === u) || l.bn?.includes(u));
  /** The life section starts switched off, so the first culture or health source switches it on. Switching it off again is respected. */
  function wake(l: Src[]) {
    const life = (x: Src) => x.feeds[0][0] === 'life';
    if (l.some(life) && !sources().some((x) => x.follow && life(x))) { const p = prefs(); run('INSERT OR REPLACE INTO kv VALUES(?,?)', 'prefs', JSON.stringify({ ...p, off: p.off.filter((k) => k !== 'life') })); }
  }
  /** The interest picker's answer: follow what was ticked, stop following what was unticked, leave every other source alone. */
  async function choose(ids: unknown, drop: unknown) {
    const named = (a: unknown) => sources().filter((s) => Array.isArray(a) && !s.mine && a.includes(s.id)), yes = named(ids), no = named(drop).filter((s) => s.follow), missed: string[] = [];
    if (!yes.length) throw new FetchError('choose at least one source', 400);
    wake(yes);
    together(() => {
      // A Bitcoin outlet that also covers other coins starts on Bitcoin only; a newspaper picked as a newspaper keeps all its news.
      for (const s of yes) if (s.kind !== 'c') run('INSERT INTO src(id,follow,filter,at) VALUES(?,1,?,?) ON CONFLICT(id) DO UPDATE SET follow=1', s.id, s.kind === 'b' ? s.filter : '', now());
      for (const s of no) if (s.kind !== 'c') run('UPDATE src SET follow=0 WHERE id=?', s.id);
      run('INSERT OR IGNORE INTO kv VALUES(?,?)', 'started', String(now()));
    });
    for (const [l, on] of [[yes.filter((s) => !s.follow), true], [no, false]] as const) for (const s of l) if (s.kind === 'c') await follow(s.id, on).catch((e) => { log('news', e.message); missed.push(s.name); });
    return { n: yes.length - missed.length, missed };
  }
  async function follow(id: string, on: boolean) {
    const s = sources().find((x) => x.id === id);
    if (!s) throw new FetchError('source not found', 404);
    if (s.kind === 'c') { await pods.act({ op: 'follow', url: s.feeds[0][1], on }); return; }
    if (on) wake([s]);
    run('INSERT INTO src(id,follow,filter,at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET follow=excluded.follow', id, on ? 1 : 0, s.filter, now());
    if (on) await Promise.all(feedsOf(s).map(([sec, u]) => readFeed(s, sec, u)));
    else if (s.mine) { run('DELETE FROM src WHERE id=?', id); run('DELETE FROM items WHERE src=?', id); run('DELETE FROM feeds WHERE src=?', id); }
  }
  /** A site, feed or podcast address. A site is asked where its feed is. */
  async function addUrl(raw: string) {
    const url = secure(/^[a-z]+:\/\//i.test(raw.trim()) ? raw : 'https://' + raw.trim());
    if (!url || !/^https:\/\/[^/]+\.[^/]+/.test(url)) throw new FetchError('that is not a web address', 400);
    const h = host(url), listed = known(url) || (/^https:\/\/[^/]+\/?$/.test(url) ? list.find((l) => l.site && (l.site === h || h.endsWith('.' + l.site))) : undefined);
    if (listed) { await follow(listed.key, true); return listed.key; }
    const tryFeed = async (u: string) => { const d = await reading(() => download(u)); if (!d) throw new FetchError('no answer'); try { return { ...parseNews(d.text), url: u, d }; } catch { return { html: d.text, at: d.url }; } };
    // A home page that refuses or is too big may still have a feed at a usual address.
    let why: Error | null = null, got: any = await tryFeed(url).catch((e) => { why = e; return { html: '', at: url }; });
    if (got.html != null) {
      const base = got.at, links = tags(got.html.slice(0, 600000), 'link').filter((a) => /alternate/i.test(a.rel || '') && /(rss|atom)\+xml/i.test(a.type || '') && a.href && !/comment/i.test(a.href + (a.title || ''))).map((a) => a.href);
      const written = tags(got.html, 'a').map((a) => a.href || '').filter((x) => /\/(rss|feed|atom)s?\/?$|\.(rss|atom)$/i.test(x) && !/comment/i.test(x)).slice(0, 2);
      const tries = [...new Set([...links.slice(0, 3), ...written, '/feed', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/news/rss', '/articles.atom', '/arc/outboundfeeds/rss/', '/news-sitemap.xml'].map((x) => { try { return secure(new URL(x, base).href); } catch { return ''; } }).filter(Boolean))].slice(0, 14);
      got = null;
      for (const u of tries) { const r: any = await tryFeed(u).catch(() => null); if (r?.items?.length) { got = r; break; } }
      if (!got) throw why || new FetchError('no news feed was found there. Try the address of the feed itself', 422);
    }
    if (!got.items.length) throw new FetchError('that feed has no stories', 422);
    const l2 = known(got.url); if (l2) { await follow(l2.key, true); return l2.key; }
    const id = 'x' + idOf(got.url), pod = got.items.slice(0, 10).filter((i: Item) => i.audio).length > 5;
    run('INSERT INTO src(id,name,kind,site,url,follow,at) VALUES(?,?,?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET follow=1', id, got.title.replace(/\s*[-|:\u2013\u2014]\s*(front ?page|home ?page|home|news|latest( news)?|rss( feed)?|all)$|\s+(rss|feeds?)$/i, '') || host(got.url), pod ? 'c' : 'a', host(got.items[0].url || got.url), got.url, now());
    const home = pod ? null : await reading(() => download(`https://${host(got.items[0].url || got.url)}/`)).catch(() => null);
    if (home) { const og = parseOg(home.text, home.url); run('UPDATE src SET icon=?, about=? WHERE id=?', secure(og.icon || ''), line(og.description || '', 300), id); }
    if (pod) await pods.act({ op: 'follow', url: got.url, on: true });
    else { const s = sources().find((x) => x.id === id)!; together(() => { store(s, '', got.items); run('INSERT OR REPLACE INTO feeds VALUES(?,?,?,?,?,?,NULL)', got.url, id, got.d.etag, got.d.modified, now(), now()); }); }
    return id;
  }
  async function act(b: Record<string, any>) {
    const op = String(b?.op || ''), id = String(b?.id || '');
    stale();
    try {
      if (op === 'pick') {
        const r = b.skip === true ? (start(), {}) : await choose(b.ids, b.drop);
        (going || Promise.resolve()).then(tick).catch((e) => log('news', e.message));
        return r;
      }
      if (op === 'follow') { if (!KEY.test(id)) throw new FetchError('bad id', 400); await follow(id, b.on === true); return settings(); }
      if (op === 'filter') {
        const s = sources().find((x) => x.id === id); if (!s || s.kind === 'c') throw new FetchError('source not found', 404);
        run('INSERT INTO src(id,follow,filter,at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET filter=excluded.filter', id, s.follow ? 1 : 0, cleanWords(b.words), now());
        const n = sources().find((x) => x.id === id)!; if (n.follow) await Promise.all(feedsOf(n).filter(([, u]) => !one('SELECT url FROM feeds WHERE url=? AND checked>?', u, now() - EVERY)).map(([sec, u]) => readFeed(n, sec, u)));
        return settings();
      }
      if (op === 'add') { const got = await addUrl(String(b.url || '')); return { ...settings(), added: got }; }
      if (op === 'opml') {
        const found = tags(String(b.text || ''), 'outline').map((a) => ({ url: secure(a.xmlurl || ''), title: line(a.text || a.title || '', 120), site: secure(a.htmlurl || '') })).filter((x) => x.url).slice(0, 300);
        if (!found.length) throw new FetchError('no sources found in that file', 422);
        together(() => { for (const x of found) { const l = known(x.url); if (l?.kind === 'c') continue; if (l) run('INSERT INTO src(id,follow,filter,at) VALUES(?,1,?,?) ON CONFLICT(id) DO UPDATE SET follow=1', l.key, l.only ? 'bn' : '', now()); else run('INSERT INTO src(id,name,kind,site,url,follow,at) VALUES(?,?,?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET follow=1', 'x' + idOf(x.url), x.title || host(x.url), 'a', host(x.site || x.url), x.url, now()); } });
        for (const x of found) { const l = known(x.url); if (l?.kind === 'c') await follow(l.key, true).catch(() => {}); }
        tick().catch((e) => log('news', e.message)); return { ...settings(), n: found.length };
      }
      if (op === 'prefs') {
        const p = prefs(), pick = (a: unknown) => (Array.isArray(a) ? a.map(String).filter((k) => SECTIONS.includes(k)) : null);
        run('INSERT OR REPLACE INTO kv VALUES(?,?)', 'prefs', JSON.stringify({ order: pick(b.order) || p.order, off: pick(b.off) || p.off, mute: b.mute == null ? p.mute : cleanWords(b.mute), home: /^[A-Z]{2}$/.test(b.home || '') ? b.home : p.home }));
        return { prefs: prefs() };
      }
      if (op === 'save') {
        if (!ID.test(id)) throw new FetchError('bad id', 400);
        if (b.on !== true) run('DELETE FROM saved WHERE id=?', id);
        else {
          const s = build().find((x) => x.id === id), r = one('SELECT img FROM items WHERE id=? AND src=?', id, s?.s || ''); if (!s) throw new FetchError('story not found', 404);
          const { score, i, i2, sig, n, ...rest } = s; run('INSERT OR REPLACE INTO saved VALUES(?,?,?)', id, now(), JSON.stringify({ ...rest, img: r?.img || '', n: [], name: names()[s.s]?.n || '' }));
        }
        return { saved: savedIds() };
      }
    } finally { stale(); }
    throw new FetchError('unknown action', 400);
  }
  return { view, act, tick, close: () => db.close() };
}
