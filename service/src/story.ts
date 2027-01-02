// story.ts — finds the big story in the owner's circle and the pictures that
// go with it (ADR-0029). A story is a name many people you follow use at once
// that they hardly used in the week before. It runs on this node and
// no AI is involved. GPL-3.0-or-later.
import type { Log } from './types.ts';

/** What the finder needs from a post; `text` has names where the post has mentions. */
export interface Said { id: string; pubkey: string; text: string; quotes?: string[]; /** Someone else's post that your circle reposted: it joins a story but does not make one. */ via?: boolean }
export interface Story { word: string; ids: string[]; people: number }

const PEOPLE = 5;   // at least this many people
const RISE = 3.5;   // used by this many times the usual share of people
const SCORE = 20;   // people x log2(rise)
// Greetings, days and months: many people say them at once, and they are not a story.
const OCCASION = new Set(('happy new year years eve christmas xmas merry easter thanksgiving halloween holiday holidays good morning night day week gm gn pv '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december '
  + 'today tomorrow yesterday weekend').split(' '));

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const clean = (s: string) => fold(s).replace(/https?:\S+|nostr:\S+/g, ' ');
const split = (s: string) => clean(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
/** The words of a text, lower case, each once. */
export const wordsOf = (s: string) => new Set(split(s).map((w) => w.toLowerCase()));
/** The words written as a name: a capital first letter, or a #tag or @name. */
const namesOf = (s: string) => new Set([...split(s).filter((w) => /^\p{Lu}/u.test(w)), ...[...clean(s).matchAll(/[#@]([\p{L}\p{N}]{3,})/gu)].map((m) => m[1])].map((w) => w.toLowerCase()));

/**
 * The story, or null on an ordinary day. `recent` is what the circle posted
 * since yesterday, `older(words)` says how many people used each word in the
 * week before and how many people posted at all.
 */
export function findStory(recent: Said[], older: (words: Set<string>) => { by: Map<string, number>; people: number }): Story | null {
  const by = new Map<string, Set<string>>(), named = new Map<string, Set<string>>(), all = new Set<string>();
  const put = (m: Map<string, Set<string>>, w: string, pk: string) => { const s = m.get(w); if (s) s.add(pk); else m.set(w, new Set([pk])); };
  for (const p of recent) if (!p.via) { all.add(p.pubkey); for (const w of wordsOf(p.text)) put(by, w, p.pubkey); for (const w of namesOf(p.text)) put(named, w, p.pubkey); }
  // More than half of the people who use it write it as a name.
  const words = [...by].filter(([w, s]) => s.size >= PEOPLE && !OCCASION.has(w) && (named.get(w)?.size || 0) > s.size / 2);
  if (!words.length) return null;
  const old = older(new Set(words.map(([w]) => w)));
  let best: { w: string; score: number } | null = null;
  for (const [w, s] of words) {
    const rise = (s.size / all.size) / (((old.by.get(w) || 0) + 1) / Math.max(old.people, all.size)), score = s.size * Math.log2(rise);
    if (rise >= RISE && score >= SCORE && score > (best?.score || 0)) best = { w, score };
  }
  if (!best) return null;
  const word = best.w, has = (t: string) => [...wordsOf(t)].some((x) => x === word || (word.length >= 4 && (x.startsWith(word) || x.endsWith(word)))); // @getAlby is Alby
  const ids = new Set(recent.filter((p) => has(p.text)).map((p) => p.id));
  for (const p of recent) if (p.quotes?.some((q) => ids.has(q))) ids.add(p.id); // and posts that quote one of them
  const mine = recent.filter((p) => ids.has(p.id));
  return { word, ids: mine.map((p) => p.id), people: new Set(mine.map((p) => p.pubkey)).size };
}

/** What a look at a picture found: its size, and whether it is a QR code. */
export interface Look { w: number; h: number; qr: boolean }
/** Fit for a thumbnail: big enough, not a thin strip, and not a payment code. */
export const fits = (l: Look) => !l.qr && l.w >= 200 && l.h >= 120 && l.w / l.h < 3.5 && l.h / l.w < 3.5;

/** Looks at pictures one after another in the background and remembers the answer. get() is undefined until then. */
export function makePics({ look, log = () => {}, max = 600, retryMs = 3600e3 }: { look: (url: string) => Promise<Look>; log?: Log; max?: number; retryMs?: number }) {
  const known = new Map<string, { ok: boolean; at: number }>(), queue = new Set<string>();
  let busy: Promise<void> | null = null, rev = 0;
  async function run() {
    for (const u of queue) {
      let ok = false, at = 0;
      try { ok = fits(await look(u)); } catch (e) { at = Date.now(); log('pics', e.message); }
      queue.delete(u); known.set(u, { ok, at }); rev++;
      if (known.size > max) known.delete(known.keys().next().value!);
    }
    busy = null;
  }
  function get(u: string) {
    const k = known.get(u);
    if (k && !(k.at && Date.now() - k.at > retryMs)) return k.ok;
    if (queue.size < 60) { queue.add(u); busy ||= Promise.resolve().then(run); }
    return undefined;
  }
  /** Waits for the checks under way, at most `ms`. */
  const settle = (ms: number) => Promise.race([busy, new Promise<void>((r) => { setTimeout(r, ms).unref(); })]);
  return { get, settle, checking: () => !!busy, rev: () => rev };
}
