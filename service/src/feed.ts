// feed.ts — turns stored events into section feeds with feature vectors.
// The node computes public features; the browser applies private weights.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { nip19 } from 'nostr-tools';
import { isRootNote, replyRefs, extract, hashtags, parseProfile, zapSats, tag } from './nostr.ts';
import { hostKind, storyKey, siteOf } from './links.ts';
import { writeRelays } from './ingest.ts';
import { emojiMap, picture } from './emoji.ts';
import type { Config, Engagement, Features, Ingest, LightPost, LinkRecord, Links, Media, NostrEvent, Note, Post, Shown, Signer, Store } from './types.ts';

/** web/rank.js, the part used here. */
interface Ranker {
  DEFAULTS: Record<string, number>;
  rerank<T>(items: T[], weights: Record<string, number>, opts?: { perAuthor?: number; by?: string }): T[];
}
type Parsed = ReturnType<typeof parseProfile>;
/** Someone with no stored profile has only the empty first four. */
type Profile = Pick<Parsed, 'name' | 'about' | 'picture' | 'nip05'> & Partial<Parsed>;
/** What reply order looks at. */
interface Ranked { created_at: number; circle?: boolean; likes?: number; reposts?: number; replies?: number; zaps?: number }
interface Outlet { site: string; domain: string; url: string; sig: string; title?: string }
/** One story while its shares are gathered. */
interface Group {
  key: string; url: string; kind: string; rec: LinkRecord | undefined; sharers: Map<string, number>; notes: Note[]; topics: Set<string>;
  f: Features; outlets?: Outlet[];
}
interface Repo { url: string; sig: string; title: string; site: string; sharers: string[]; created_at: number; pubkey: string }

const ctx: { HibikiRank?: Ranker } = {};
vm.runInNewContext(fs.readFileSync(new URL('../../web/rank.js', import.meta.url), 'utf8'), ctx);
export const Rank = ctx.HibikiRank!;

const H = 3600;
const VIEWER = 'https://njump.me/'; // open-source page that shows any Nostr post in a browser
const SECTIONS = ['today', 'circle', 'news', 'watch', 'listen', 'read'];
const MENTION = /nostr:(npub1[02-9ac-hj-np-z]{58}|nprofile1[02-9ac-hj-np-z]+|note1[02-9ac-hj-np-z]{58}|nevent1[02-9ac-hj-np-z]+|naddr1[02-9ac-hj-np-z]+)/g;

/**
 * Reply order everywhere (peek and panel): people you follow first, then by
 * popularity (likes + 2x reposts + 2x replies + zaps on a log scale), then oldest
 * first so conversations read in order when nothing stands out.
 */
export function replyScore(r: Partial<Ranked>) {
  return (r.likes || 0) + 2 * (r.reposts || 0) + 2 * (r.replies || 0) + Math.log10(1 + (r.zaps || 0));
}
export function orderReplies<T extends Ranked>(list: T[]) {
  return list.slice().sort((a, b) => (b.circle ? 1 : 0) - (a.circle ? 1 : 0) || replyScore(b) - replyScore(a) || a.created_at - b.created_at);
}

export function spamScore(ev: Post, dupes?: number) {
  let s = 1;
  const tags = ev.tags.filter((t) => t[0] === 't').length;
  const ps = ev.tags.filter((t) => t[0] === 'p').length;
  const text = (ev.content || '').replace(/https?:\/\/\S+/g, '').trim();
  if (tags > 6) s *= 0.5;
  if (ps > 8) s *= 0.3;
  if (ev.kind === 1 && text.length < 3 && !/https:\/\//.test(ev.content)) s *= 0.3;
  if ((ev.content.match(/https?:\/\//g) || []).length > 5) s *= 0.5;
  if (dupes && dupes > 1) s *= 0.2;
  return s;
}

/** Words someone added beyond the links and mentions: a share with a comment counts more than a bare one. */
export const commentLen = (content: string) => (content || '').replace(/https?:\/\/\S+|nostr:\S+/g, '').replace(/\s+/g, ' ').trim().length;
/** A readable headline from the address when the page could not be read. */
export function slugTitle(u: string) {
  try {
    const seg = new URL(u).pathname.split('/').filter(Boolean).pop() || '';
    const t = decodeURIComponent(seg).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').replace(/\b\d{5,}\b/g, '')
      .split(' ').filter((w) => w && !(/\d/.test(w) && /^[0-9a-f]{4,}$/i.test(w))).join(' ');
    return t.split(' ').filter((w) => /[a-z]{2}/i.test(w)).length >= 3 ? t[0].toUpperCase() + t.slice(1, 160) : '';
  } catch { return ''; }
}

// Words that say nothing about which event a headline is about (en, de, fr, es).
const STOP = new Set(('the and for with from that this what when where which into over after about than more says said will can have has not but you your our are was were its how why who new news live update '
  + 'der die das und den dem des ein eine einer mit von fur ist im auf nicht sich als auch nach bei aus zum zur wie '
  + 'les des une pour dans sur par pas est qui que avec '
  + 'los las del una por para con que est').split(' '));
/** The distinctive words of a headline, for telling when two outlets cover one event. */
const NO_TOPIC = new Set(['uncategorized', 'uncategorised', 'news', 'nostr', 'general', 'misc', 'other']);

export function headWords(t: string | undefined) {
  return new Set(String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w)));
}
/** Same event: at least 3 distinctive words shared, covering half of the shorter headline. */
export function sameEvent(a: Set<string>, b: Set<string>) {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n >= 3 && n / Math.min(a.size, b.size) >= 0.5;
}

export function makeFeed({ cfg, store, ingest, signer, links = null }: { cfg: Config; store: Store; ingest: Ingest; signer: Signer; links?: Links | null }) {
  const g = ingest.graph;
  // Reads go straight to the database: the store would keep a second copy of
  // every event it hands out (ADR-0013).
  const db = store.database;
  const now = () => Math.floor(Date.now() / 1000);

  function profile(pk: string) {
    const ev = db.getReplaceable(0, pk);
    if (!ev) ingest.want?.(pk);
    const p: Profile = ev ? parseProfile(ev) : { name: '', about: '', picture: '', nip05: '' };
    return { name: p.name || nip19.npubEncode(pk).slice(0, 12) + '…', about: p.about.slice(0, 400), nip05: p.nip05, lud16: p.lud16 || '', zap: !!(p.lud16 || p.lud06), pic: p.picture ? signer.img(p.picture, 96) : null, npub: nip19.npubEncode(pk) };
  }

  // Everything that points at one post, newest first, without signatures or the
  // copy of the post a repost carries.
  const about = db.db.prepare(`SELECT e.kind, e.pubkey, e.tags, CASE e.kind WHEN 7 THEN e.content END AS content
    FROM event_tags t CROSS JOIN events e ON e.id = t.event_id
    WHERE t.tag_name = 'e' AND t.tag_value = ? AND e.kind IN (1, 6, 7, 16, 9735) ORDER BY e.created_at DESC, e.id`);
  const NONE: Engagement = { ce: 0, ge: 0, z: 0, rp: 0, replies: 0, via: [], me: null };

  /** Engagement on a set of ids, split into circle and wider audience. `m` keeps earlier counts. */
  function engagement(ids: string[], m = new Map<string, Engagement>()) {
    const set = new Set(ids);
    for (const id of set) {
      if (m.has(id)) continue;
      const x: Engagement = { ...NONE, via: [] }, near = new Set<string>();
      m.set(id, x);
      for (const e of about.iterate(id) as unknown as Iterable<Post>) {
        e.tags = JSON.parse(e.tags as unknown as string);
        if (e.kind === 1) { const r = replyRefs(e); if ((set.has(r.reply!) ? r.reply : r.root) === id) x.replies++; continue; }
        if (e.tags.findLast((t) => t[0] === 'e')?.[1] !== id || (e.kind === 7 && e.content === '-')) continue;
        let who = e.pubkey;
        if (e.kind === 9735) { x.z += zapSats(e); try { who = JSON.parse(tag(e, 'description') || '{}').pubkey || who; } catch {} }
        const rp = e.kind === 6 || e.kind === 16;
        x.ge += rp ? 2 : 1;
        if (rp) x.rp++;
        // The owner's own likes and reposts mark the post as theirs but do not
        // boost it: liking something must not reshuffle your own feed.
        if (who === cfg.owner) { if (e.kind === 7) (x.me ||= {}).l = 1; else if (rp) (x.me ||= {}).r = 1; continue; }
        if (!g.follows.has(who) || near.has(who)) continue;
        near.add(who); x.ce++;
        if (x.via.length < 3) x.via.push({ pk: who, how: rp ? 'reposted' : e.kind === 9735 ? 'zapped' : 'liked' });
      }
    }
    return m;
  }

  function quoteRefs(content: string) {
    const out: string[] = [];
    for (const m of (content || '').matchAll(MENTION)) {
      try {
        const d = nip19.decode(m[1]);
        if (d.type === 'note') out.push(d.data);
        else if (d.type === 'nevent') out.push(d.data.id);
      } catch {}
    }
    return out.slice(0, 2);
  }
  function mentionPks(content: string | undefined) {
    const out = new Set<string>();
    for (const m of (content || '').matchAll(MENTION)) {
      try { const d = nip19.decode(m[1]); if (d.type === 'npub') out.add(d.data); else if (d.type === 'nprofile') out.add(d.data.pubkey); } catch {}
    }
    return out;
  }

  function mediaOut(list: Media[]) {
    return list.map((x) => ({
      type: x.type,
      alt: x.alt,
      dim: x.dim,
      src: x.type === 'image' ? picture(signer, x.url, 640) : signer.media(x.url),
      full: x.type === 'image' ? picture(signer, x.url, 1080) : null,
      thumb: x.thumb ? signer.img(x.thumb, 640) : null,
    }));
  }

  /** What ranking needs from a post. The card is built later, only for posts that are shown (ADR-0013). */
  function light(ev: NostrEvent, eng: Map<string, Engagement>, dupes?: Map<string, number>): LightPost {
    const { media, links } = extract(ev), e = eng.get(ev.id) || NONE;
    return {
      ev, e, media, links, id: ev.id, pubkey: ev.pubkey, created_at: ev.created_at,
      f: { c: g.follows.has(ev.pubkey) || ev.pubkey === cfg.owner ? 1 : 0, h: g.hop2.get(ev.pubkey) || 0, ce: e.ce, ge: e.ge, z: e.z, a: Math.max(0, (now() - ev.created_at) / H), s: spamScore(ev, dupes?.get(hashText(ev))), m: media.length ? 1 : 0, l: links.length ? 1 : 0 },
    };
  }

  /** Card shape shared by every section, from a light post. */
  function item({ ev, e, media, links, f, repostedBy }: LightPost) {
    const cw = ev.tags.find((t) => t[0] === 'content-warning');
    const limit = ev.kind === 30023 ? 1200 : 4000;
    return {
      id: ev.id, kind: ev.kind, pubkey: ev.pubkey, created_at: ev.created_at,
      content: ev.kind === 30023 ? (tag(ev, 'summary') || ev.content).slice(0, limit) : ev.content.slice(0, limit),
      title: tag(ev, 'title')?.slice(0, 200) || null,
      image: ev.kind === 30023 && tag(ev, 'image')?.startsWith('https://') ? signer.img(tag(ev, 'image'), 1080) : null,
      d: ev.kind >= 30000 ? tag(ev, 'd') || '' : undefined,
      t: hashtags(ev),
      emoji: emojiMap(ev, signer),
      cw: cw ? (cw[1] || 'sensitive').slice(0, 80) : null,
      media: mediaOut(media),
      links: links.map((url) => ({ url, sig: signer.link(url) })),
      quotes: quoteRefs(ev.content),
      replies: e.replies,
      via: e.via,
      me: e.me || undefined,
      f, repostedBy,
    };
  }
  const card = (ev: NostrEvent, eng: Map<string, Engagement>) => item(light(ev, eng));

  const hashText = (ev: NostrEvent) => crypto.createHash('sha1').update((ev.content || '').trim().toLowerCase()).digest('base64').slice(0, 12);

  const circle = () => [cfg.owner, ...g.follows, ...g.hop2.keys()];
  function candidates(kinds: number[], sinceH: number, authors = circle()) {
    return db.getByFilters({ kinds, since: now() - sinceH * H, authors, limit: 3000 }).filter((e) => !g.mutes.has(e.pubkey));
  }
  /** The post a repost points at: the stored one, or the copy inside it. */
  function original(e: Pick<Post, 'tags' | 'content'>): NostrEvent | null {
    const id = e.tags.find((t) => t[0] === 'e')?.[1];
    let ev = id ? db.getEvent(id) : undefined;
    if (id && !ev) { try { const j = JSON.parse(e.content); if (j && j.id === id && j.kind === 1) ev = j; } catch {} }
    return ev && isRootNote(ev) && !g.mutes.has(ev.pubkey) ? ev : null;
  }

  /** The circle's posts and reposts in a window; Today reads them once and uses them for every part of the page. */
  const recent = (sinceH: number) => ({ evs: candidates([1, 6, 20], sinceH), eng: new Map<string, Engagement>() });

  /** Original posts and reposts of originals from the circle (+2-hop explore). */
  function circleItems(sinceH = 48, { evs, eng } = recent(sinceH)) {
    const since = now() - sinceH * H, all = new Map<string, NostrEvent>(), reposted = new Map<string, { ev: NostrEvent; by: string[] }>();
    for (const e of evs) {
      if (e.created_at < since) continue;
      if (e.kind !== 6) { if (e.kind === 20 || isRootNote(e)) all.set(e.id, e); continue; }
      const ev = original(e);
      if (!ev) continue;
      if (!reposted.has(ev.id)) reposted.set(ev.id, { ev, by: [] });
      if (g.follows.has(e.pubkey)) reposted.get(ev.id)!.by.push(e.pubkey);
    }
    for (const [id, r] of reposted) if (!all.has(id)) all.set(id, r.ev);
    const dupes = new Map<string, number>();
    for (const e of all.values()) { const h = hashText(e); dupes.set(h, (dupes.get(h) || 0) + 1); }
    engagement([...all.keys()], eng);
    return [...all.values()].map((e) => {
      const x = light(e, eng, dupes), by = reposted.get(e.id)?.by;
      if (by?.length) { x.repostedBy = by.slice(0, 3); x.f.c = 1; x.f.ce += by.length; }
      return x;
    });
  }

  /** Replies to `id` (direct or in its thread), muted authors removed. */
  function repliesTo(id: string, limit: number) {
    return db.getByFilters({ kinds: [1], '#e': [id], limit })
      .filter((r) => { const x = replyRefs(r); return (x.reply === id || x.root === id) && !g.mutes.has(r.pubkey); });
  }
  function replyOut(r: NostrEvent, eng: Map<string, Engagement>, parent: string | null) {
    const e = eng.get(r.id) || NONE;
    const circle = g.follows.has(r.pubkey) || r.pubkey === cfg.owner;
    return { id: r.id, pubkey: r.pubkey, created_at: r.created_at, parent, circle, emoji: emojiMap(r, signer), likes: e.ge - 2 * e.rp, reposts: e.rp, replies: e.replies, zaps: e.z, s: spamScore(r) };
  }

  /** A reply as sent to the browser, and a card with what each view adds to it. */
  type Reply = ReturnType<typeof replyOut> & { content: string; media: ReturnType<typeof mediaOut>; dup?: number };
  type Card = ReturnType<typeof item> & { peek?: Omit<Reply, 's'>[]; imgs?: Record<string, string | null>; highlights?: { pubkey: string; text: string }[] };

  /** Two best replies for the inline peek: people you know first, then the most popular. */
  function peekAll(items: Card[]) {
    const per = new Map(items.map((it) => [it.id, repliesTo(it.id, 120)]));
    const eng = engagement([...per.values()].flat().map((r) => r.id));
    for (const it of items) {
      const rs = per.get(it.id)!.map((r) => ({ ...replyOut(r, eng, replyRefs(r).reply), content: r.content.slice(0, 400), media: mediaOut(extract(r).media.slice(0, 1)) })).filter((r) => r.s >= 0.5 && r.parent === it.id);
      it.peek = orderReplies(rs).slice(0, 2).map(({ s, ...r }) => r);
    }
  }

  function withProfiles(items: Shown[], extraPks: string[] = []) {
    const pks = new Set(extraPks);
    for (const it of items) {
      pks.add(it.pubkey);
      for (const v of it.via || []) pks.add(v.pk);
      for (const p of it.repostedBy || []) pks.add(p);
      for (const r of it.peek || []) pks.add(r.pubkey);
      for (const s of it.sharers || []) pks.add(s);
      for (const p of mentionPks(it.content)) pks.add(p);
      for (const n of it.notes || []) pks.add(n.pubkey);
    }
    const profiles: Record<string, ReturnType<typeof profile>> = {};
    for (const pk of pks) profiles[pk] = profile(pk);
    return profiles;
  }

  function quoted(items: Shown[]) {
    const q: Record<string, unknown> = {};
    for (const it of items) for (const id of it.quotes || []) {
      const ev = db.getEvent(id);
      if (ev && ev.kind === 1) q[id] = { id, pubkey: ev.pubkey, created_at: ev.created_at, content: ev.content.slice(0, 600), emoji: emojiMap(ev, signer), media: mediaOut(extract(ev).media.slice(0, 1)) };
    }
    return q;
  }

  function top(items: LightPost[], n = 120) {
    return Rank.rerank(items, Rank.DEFAULTS).slice(0, n);
  }

  /**
   * Shared links grouped into stories (ADR-0005). Only articles reach News;
   * videos go to Watch and code to the Dev strip; shops, social posts and other
   * pages are left out. Links not read yet count as articles until they are;
   * a link nobody could read needs two sharers and a readable address.
   */
  const richness = (r: LinkRecord | undefined) => (!r || r.failed ? 0 : 1 + (r.title ? 1 : 0) + (r.tldr ? 2 : 0) + (r.image ? 1 : 0));
  function linkStories(want = 'article', src?: ReturnType<typeof recent>) {
    const items = circleItems(72, src).filter((it) => it.links.length);
    links?.want([...new Set(items.flatMap((it) => it.links))]);
    const groups = new Map<string, Group>(), dev = new Map<string, Repo>();
    for (const it of items) {
      const text = it.ev.content, said = commentLen(text) >= 20;
      for (const url of it.links) {
        const rec = links?.get(url);
        const kind = rec ? rec.kind : hostKind(url) || 'pending';
        if (kind === 'code' && want === 'article') {
          const k = storyKey(url);
          if (!dev.has(k)) dev.set(k, { url, sig: signer.link(url), title: new URL(url).pathname.split('/').filter(Boolean).slice(0, 2).join('/') || siteOf(url), site: siteOf(url), sharers: [], created_at: 0, pubkey: '' });
          const d = dev.get(k)!; if (!d.sharers.includes(it.pubkey)) d.sharers.push(it.pubkey); d.created_at = Math.max(d.created_at, it.created_at);
          continue;
        }
        const ok = want === 'article' ? kind === 'article' || kind === 'pending' || kind === 'unknown' : kind === want;
        if (!ok) continue;
        const key = rec?.key || storyKey(url);
        if (!groups.has(key)) groups.set(key, { key, url, kind, rec, sharers: new Map(), notes: [], topics: new Set(), f: { c: 0, h: 0, ce: 0, ge: 0, z: 0, a: Infinity, s: 0, d: 0, m: 0 } });
        const c = groups.get(key)!;
        // Several addresses for one story: keep the copy the node read best.
        if (richness(rec) > richness(c.rec)) { c.rec = rec; c.url = url; c.kind = kind; }
        const share = (pk: string, worth: number) => {
          const w = worth * (g.follows.has(pk) || pk === cfg.owner ? 1 : 0.5);
          c.sharers.set(pk, Math.max(c.sharers.get(pk) || 0, w));
        };
        share(it.pubkey, said ? 1 : 0.35);
        for (const pk of it.repostedBy || []) share(pk, 0.35);
        for (const t of hashtags(it.ev)) { const v = String(t).toLowerCase().slice(0, 40); if (c.topics.size < 12 && !NO_TOPIC.has(v)) c.topics.add(v); }
        if (said && c.notes.length < 8) c.notes.push({ id: it.id, pubkey: it.pubkey, content: text.slice(0, 280), created_at: it.created_at });
        else if (c.notes.length < 8 && !c.notes.some((n) => n.pubkey === it.pubkey)) c.notes.push({ id: it.id, pubkey: it.pubkey, content: text.slice(0, 280), created_at: it.created_at, bare: 1 });
        const f = c.f;
        f.c = f.c || it.f.c; f.h = Math.max(f.h, it.f.h); f.ce += it.f.ce; f.ge += it.f.ge; f.z += it.f.z; f.a = Math.min(f.a, it.f.a); f.s = Math.max(f.s, it.f.s);
      }
    }
    // One event, several outlets: fold the smaller stories into the most shared one.
    const titled = [...groups.values()].filter((c) => c.rec?.title && c.kind === 'article').map((c) => ({ c, w: headWords(c.rec!.title), d: siteOf(c.url), gone: false }));
    titled.sort((a, b) => b.c.sharers.size - a.c.sharers.size);
    for (let i = 0; i < titled.length; i++) {
      const A = titled[i];
      if (A.gone || A.w.size < 3) continue;
      for (let j = i + 1; j < titled.length; j++) {
        const B = titled[j];
        if (B.gone || B.d === A.d || B.w.size < 3 || !sameEvent(A.w, B.w)) continue;
        B.gone = true;
        const a = A.c, b = B.c;
        (a.outlets ||= []).push({ site: b.rec!.site || B.d, domain: B.d, url: b.url, sig: signer.link(b.url), title: b.rec!.title });
        for (const [pk, w] of b.sharers) a.sharers.set(pk, Math.max(a.sharers.get(pk) || 0, w));
        for (const n of b.notes) if (!a.notes.some((x) => x.id === n.id)) a.notes.push(n);
        for (const t of b.topics) a.topics.add(t);
        a.f.ce += b.f.ce; a.f.ge += b.f.ge; a.f.z += b.f.z; a.f.a = Math.min(a.f.a, b.f.a); a.f.h = Math.max(a.f.h, b.f.h);
        groups.delete(b.key);
      }
    }
    const stories = [];
    for (const c of groups.values()) {
      // A link nobody could read needs a second sharer before it is shown.
      if (c.kind === 'unknown' && (c.sharers.size < 2 || !slugTitle(c.url))) continue;
      // Not read yet: show it only if the address itself reads like a headline.
      if (c.kind === 'pending' && !slugTitle(c.url)) continue;
      const r: Partial<LinkRecord> = c.rec || {};
      const pks = [...c.sharers.keys()].sort((a, b) => c.sharers.get(b)! - c.sharers.get(a)!);
      c.f.d = [...c.sharers.values()].reduce((a, b) => a + b, 0);
      c.f.m = r.image ? 1 : 0;
      // Best note first: comments before bare shares, circle before others.
      const notes = c.notes.sort((a, b) => (a.bare || 0) - (b.bare || 0) || (c.sharers.get(b.pubkey) || 0) - (c.sharers.get(a.pubkey) || 0)).slice(0, 8);
      stories.push({
        id: signer.link(c.url), url: c.url, sig: signer.link(c.url), pubkey: pks[0], site: r.site || siteOf(r.url || c.url), domain: siteOf(c.url),
        topics: [...c.topics].slice(0, 6), outlets: (c.outlets || []).slice(0, 5),
        created_at: Math.max(...c.notes.map((n) => n.created_at), 0) || now() - Math.round(c.f.a * H),
        sharers: pks.slice(0, 8), shared: pks.length, inCircle: pks.filter((pk) => g.follows.has(pk) || pk === cfg.owner).length, notes: notes.map(({ bare, ...n }) => n),
        meta: c.rec && !c.rec.failed ? { site: r.site, title: r.title, tldr: r.tldr?.[0] || r.description?.slice(0, 200) || '', readMinutes: r.readMinutes, image: r.image, icon: r.icon }
          : { site: siteOf(c.url), title: slugTitle(c.url), tldr: '', readMinutes: null, image: null, icon: null, pending: c.rec ? 0 : 1 },
        f: c.f,
      });
    }
    for (const d of dev.values()) d.pubkey = d.sharers[0];
    return { stories, dev: [...dev.values()].sort((a, b) => b.sharers.length - a.sharers.length || b.created_at - a.created_at) };
  }

  let looked = 0; // the last stored row whose links were queued
  /** Queues the links in posts stored since the last call for a background read (after a restart: the last 72 hours). */
  function warmLinks() {
    if (!links) return;
    const last = db.db.prepare('SELECT max(rowid) AS n FROM events').get()!.n as number || 0, near = new Set(circle()), urls = new Set<string>();
    for (const r of db.each<Omit<Post, 'tags'> & { tags: string }>(`SELECT kind, pubkey, content, tags FROM events WHERE rowid > ? AND kind IN (1, 6, 20) AND created_at >= ?
        AND (kind = 6 OR content LIKE '%https://%')`, looked, now() - 72 * H)) {
      if (!near.has(r.pubkey) || g.mutes.has(r.pubkey)) continue;
      const e: Post = { ...r, tags: JSON.parse(r.tags) }, ev = e.kind === 6 ? original(e) : e;
      if (ev && (ev.kind === 20 || isRootNote(ev))) for (const u of extract(ev).links) urls.add(u);
    }
    if (links.want([...urls]) !== false) looked = last; // a full queue: the rest next time
  }

  const video = (n: number) => {
    const vids = candidates([1, 21, 22], 7 * 24).filter((e) => (e.kind !== 1 || isRootNote(e)) && extract(e).media.some((m) => m.type === 'video'));
    const eng = engagement(vids.map((e) => e.id));
    return top(vids.map((e) => light(e, eng)), n).map(item);
  };
  const live = (n: number) => db.getByFilters({ kinds: [30311], authors: [...g.follows], since: now() - 12 * H, limit: 50 })
    .filter((e) => tag(e, 'status') === 'live').slice(0, n)
    .map((e) => ({ id: e.id, pubkey: e.pubkey, created_at: e.created_at, title: (tag(e, 'title') || 'Live').slice(0, 120), image: tag(e, 'image')?.startsWith('https://') ? signer.img(tag(e, 'image'), 640) : null, viewers: Number(tag(e, 'current_participants')) || null, f: { c: 1, a: 0, ce: 0, ge: 0, z: 0 } }));
  const articles = (n: number) => {
    const arts = candidates([30023], 30 * 24), eng = engagement(arts.map((e) => e.id));
    return top(arts.map((e) => light(e, eng)), n).map(item);
  };
  const ranked = (stories: ReturnType<typeof linkStories>['stories'], n: number) => Rank.rerank(stories, Rank.DEFAULTS, { perAuthor: 2, by: 'domain' }).slice(0, n);

  interface Section {
    items?: Card[]; read?: Card[]; watch?: Card[]; hero?: Card | null; live?: ReturnType<typeof live>; dev?: Repo[];
    clusters?: ReturnType<typeof ranked>; news?: ReturnType<typeof ranked>; shared?: ReturnType<typeof ranked>;
    highlights?: { pubkey: string }[]; curators?: { pubkey: string }[];
  }
  const builders: Record<string, () => Section> = {
    circle() {
      const items = top(circleItems(), 150).map(item);
      peekAll(items.slice(0, 60));
      return { items };
    },
    news() {
      const { stories, dev } = linkStories();
      const curators = db.getByFilters({ kinds: [30004], authors: [...g.follows], limit: 40 })
        .map((e) => ({ id: e.id, pubkey: e.pubkey, title: (tag(e, 'title') || tag(e, 'd') || '').slice(0, 80), size: e.tags.filter((t) => t[0] === 'a' || t[0] === 'e').length }))
        .filter((c) => c.size > 0).slice(0, 12);
      return { clusters: ranked(stories, 60), curators, dev: dev.slice(0, 6) };
    },
    watch: () => ({ items: video(60), live: live(50), shared: ranked(linkStories('video').stories, 8) }),
    listen() {
      const evs = candidates([1], 7 * 24).filter((e) => isRootNote(e) && extract(e).media.some((m) => m.type === 'audio'));
      const eng = engagement(evs.map((e) => e.id));
      return { items: top(evs.map((e) => light(e, eng)), 60).map(item) };
    },
    read() {
      const hl = db.getByFilters({ kinds: [9802], authors: [...g.follows], limit: 60 })
        .map((e) => ({ id: e.id, pubkey: e.pubkey, created_at: e.created_at, text: e.content.slice(0, 400), source: (tag(e, 'r') || '').startsWith('https://') ? tag(e, 'r') : null, a: tag(e, 'a') || null }));
      return { items: articles(60), highlights: hl.slice(0, 30) };
    },
    today() {
      const src = recent(72), news = ranked(linkStories('article', src).stories, 5);
      const items = top(circleItems(48, src), 150).filter((x) => x.f.ce > 0 || x.f.m).slice(0, 12).map(item);
      peekAll(items);
      return { hero: items.find((x) => x.media.some((m) => m.type === 'image')) || items[0] || null, items, read: articles(4), watch: video(4), live: live(3), news };
    },
  };

  function section(name: string) {
    if (!SECTIONS.includes(name)) throw Object.assign(new Error('unknown section'), { status: 400 });
    const out = builders[name]();
    const all: Shown[] = [...(out.items || []), ...(out.read || []), ...(out.watch || []), ...(out.clusters || []), ...(out.news || []), ...(out.shared || []), ...(out.dev || []), ...(out.hero ? [out.hero] : [])];
    const extra = [...(out.live || []), ...(out.highlights || []), ...(out.curators || [])].map((x) => x.pubkey);
    return { section: name, ...out, profiles: withProfiles(all, extra), quoted: quoted(all), graph: { follows: g.follows.size, hop2: g.hop2.size, updated: g.updated }, generated: now() };
  }

  /** Full conversation for the right panel, every reply, best first. */
  function thread(id: string) {
    const root = db.getEvent(id);
    const rs = repliesTo(id, 500);
    const eng = engagement([id, ...rs.map((r) => r.id)]);
    // The same person posting the same words more than once shows once, with a count.
    const seen = new Map<string, Reply & { dup: number }>(), uniq: (Reply & { dup: number })[] = [];
    for (const r of [...rs].sort((a, b) => a.created_at - b.created_at)) {
      const k = r.pubkey + '|' + r.content.trim().toLowerCase();
      if (seen.has(k)) { seen.get(k)!.dup++; continue; }
      const x = { ...replyOut(r, eng, replyRefs(r).reply), content: r.content.slice(0, 2000), media: mediaOut(extract(r).media.slice(0, 2)), dup: 1 };
      seen.set(k, x); uniq.push(x);
    }
    const replies = orderReplies(uniq).map((r) => (r.dup > 1 ? r : (({ dup, ...x }) => x)(r)));
    const spam = replies.filter((r) => r.s < 0.5).length;
    const items = root ? [card(root, eng)] : [];
    return { root: items[0] || null, replies: replies.filter((r) => r.s >= 0.5), hiddenSpam: spam, profiles: withProfiles([...items, ...replies]), quoted: quoted(items) };
  }

  /** A person's page: their profile, how they relate to the owner, and their recent original posts. */
  function author(pk: string) {
    const ev = db.getReplaceable(0, pk);
    const p: Partial<Parsed> = ev ? parseProfile(ev) : {};
    const posts = db.getByFilters({ kinds: [1, 20, 21, 22, 30023], authors: [pk], limit: 200 })
      .filter((e) => e.kind !== 1 || isRootNote(e)).sort((a, b) => b.created_at - a.created_at).slice(0, 40);
    const eng = engagement(posts.map((e) => e.id));
    const items = posts.map((e) => card(e, eng));
    const prof = { ...profile(pk), url: VIEWER + nip19.npubEncode(pk), about: p.about || '', site: p.website || '', big: p.picture ? signer.img(p.picture, 320) : null, banner: p.banner ? signer.img(p.banner, 1080) : null };
    const known = knownBy(pk), list = db.getReplaceable(3, pk); // follow lists stay out of memory
    const more = { follows: list ? list.tags.filter((t) => t[0] === 'p').length : null, known: known.length, knownPks: known.slice(0, 12), relays: writeRelays(db.getReplaceable(10002, pk)) };
    return {
      pubkey: pk, profile: prof, items, more,
      rel: { owner: pk === cfg.owner, follow: g.follows.has(pk), hop2: g.hop2.get(pk) || 0, muted: g.mutes.has(pk) },
      profiles: withProfiles(items, [pk, ...more.knownPks]), quoted: quoted(items),
    };
  }

  /** People you follow who follow `pk`, read from the stored follow lists. */
  function knownBy(pk: string) {
    const sql = db.db.prepare('SELECT pubkey FROM events WHERE kind = 3 AND instr(tags, ?) > 0');
    return sql.all(pk).map((r) => r.pubkey as string).filter((p) => p !== pk && g.follows.has(p));
  }

  /**
   * What sharing a post needs (ADR-0010): its public link and Nostr address,
   * the tags a quote carries, and the repost event to sign (NIP-18: kind 6 for
   * notes, 16 for anything else).
   */
  function share(id: string) {
    const ev = db.getEvent(id);
    if (!ev) return null;
    const { kind, pubkey } = ev, relay = ingest.hint?.(pubkey) || '', relays = relay ? [relay] : [];
    const d = tag(ev, 'd') || '', addr = kind >= 30000 && kind < 40000 ? `${kind}:${pubkey}:${d}` : null;
    const nid = addr ? nip19.naddrEncode({ kind, pubkey, identifier: d, relays }) : nip19.neventEncode({ id, author: pubkey, kind, relays });
    const secret = ev.tags.some((t) => t[0] === '-'), full = JSON.stringify({ id, pubkey, created_at: ev.created_at, kind, tags: ev.tags, content: ev.content, sig: ev.sig });
    return {
      nid, url: VIEWER + nid,
      quote: [['q', addr || id, relay, ...(addr ? [] : [pubkey])], ['p', pubkey]],
      repost: { kind: kind === 1 ? 6 : 16, content: secret || full.length > 40000 ? '' : full, tags: [['e', id, relay], ['p', pubkey], ...(kind === 1 ? [] : [['k', String(kind)]]), ...(addr ? [['a', addr, relay]] : [])] },
    };
  }

  /** Full long-form article for the reader. */
  function note(id: string) {
    const ev = db.getEvent(id);
    if (!ev) return null;
    const it: Card = card(ev, engagement([id]));
    it.content = ev.content.slice(0, 200000);
    // Pre-sign every image the article embeds; the napplet can load nothing else.
    it.imgs = {};
    for (const m of it.content.matchAll(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/g)) if (Object.keys(it.imgs).length < 40) it.imgs[m[1]] = signer.img(m[1], 1080);
    if (ev.kind === 30023) {
      const addr = `30023:${ev.pubkey}:${tag(ev, 'd') || ''}`;
      it.highlights = db.getByFilters({ kinds: [9802], '#a': [addr], limit: 50 }).map((h) => ({ pubkey: h.pubkey, text: h.content.slice(0, 400) }));
    }
    return { item: it, profiles: withProfiles([it], (it.highlights || []).map((h) => h.pubkey)) };
  }

  /** Owner's signal page: who is shaping the feed, and how. */
  function signal() {
    const items = circleItems(48);
    const by = new Map<string, number>();
    for (const it of items) by.set(it.pubkey, (by.get(it.pubkey) || 0) + 1);
    const voices = [...by].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([pk, n]) => ({ pk, n, circle: g.follows.has(pk) }));
    const tags = new Map<string, number>();
    for (const it of items) for (const t of hashtags(it.ev)) tags.set(t, (tags.get(t) || 0) + 1);
    return {
      follows: g.follows.size, hop2: g.hop2.size, mutes: g.mutes.size, relays: ingest.state.relaysUsed,
      lastSync: ingest.state.lastSync, items48h: items.length,
      originals: items.filter((i) => i.f.c).length, explore: items.filter((i) => !i.f.c).length,
      voices, topics: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 16),
      profiles: withProfiles([], voices.map((v) => v.pk)),
    };
  }

  /** Posts kept elsewhere, such as in a group, as cards with the people they name. */
  function cards(evs: NostrEvent[], people: string[] = []) { const items = evs.map((e) => card(e, new Map())); return { items, profiles: withProfiles(items, people) }; }

  /** How the owner and someone are tied, and a trust score from 0 to 100: how
   *  many of the people the owner follows also follow them, on a scale where
   *  the first few count most and the best known of them is 100 (ADR-0025). Null until the first count
   *  after a start is done, so nobody looks untrusted while it runs. */
  function ties(pk: string) {
    const you = g.follows.has(pk), has = (p: string, q: string) => !!db.getReplaceable(3, p)?.tags.some((t) => t[0] === 'p' && t[1] === q);
    let by = you ? g.fans.get(pk) || 0 : g.hop2.get(pk) || 0;
    if (!you && !by) for (const p of g.follows) if (has(p, pk)) by++; // only for a key somebody pasted
    const top = Math.max(1, ...g.fans.values());
    return { you, back: you ? g.back.has(pk) : has(pk, cfg.owner), by, trust: !g.updated ? null : Math.min(100, Math.round(100 * Math.log1p(by) / Math.log1p(top))) };
  }
  const plain = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  /** People you follow whose name or npub has `q` in it, for inviting to a private group. */
  function people(q: string) {
    const w = q.trim().toLowerCase().slice(0, 80), all = [...g.follows].map((pk) => [pk, profile(pk)] as const);
    const rank = (p: { name: string }) => (w && !p.name.toLowerCase().startsWith(w) ? 1 : 0), fans = (pk: string) => g.fans.get(pk) || 0;
    // A name somebody better known already uses is the usual sign of a copy.
    const best = new Map<string, string>();
    for (const [pk, p] of all) { const n = plain(p.name), o = best.get(n); if (n && (!o || fans(pk) > fans(o))) best.set(n, pk); }
    const card = (pk: string, p: ReturnType<typeof profile>) => ({ pk, ...p, ...ties(pk), twin: (best.get(plain(p.name)) ?? pk) !== pk });
    if (/^[0-9a-f]{64}$/.test(w)) return [card(w, profile(w))];
    return all.filter(([, p]) => !w || p.name.toLowerCase().includes(w) || p.npub.startsWith(w) || p.nip05.toLowerCase().includes(w))
      .sort((a, b) => rank(a[1]) - rank(b[1]) || fans(b[0]) - fans(a[0]) || a[1].name.localeCompare(b[1].name)).slice(0, 40).map(([pk, p]) => card(pk, p));
  }

  return { engagement, cards, people, mentionPks, section, thread, note, author, share, signal, profile, warmLinks, SECTIONS };
}
