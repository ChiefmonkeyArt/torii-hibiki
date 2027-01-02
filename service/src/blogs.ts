// Hibiki - search for personal blogs (ADR-0028). GPL-3.0-or-later.
//
// The list is one packed file, made by tools/build-blogs.mjs. A search reads it
// from disk line by line and lets it go again, so it costs no memory between
// searches, and what you search for never leaves the node.

import fs from 'node:fs';
import zlib from 'node:zlib';
import { fetchBuffer } from './safefetch.ts';
import { line, secure } from './podcasts.ts';

export interface Blog { name: string; url: string; about: string }
const FILE = new URL('../src/blogs.tsv.gz', import.meta.url), SHOW = 40;
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Every word must start a word in the blog's name, its own description or its subjects. The name counts most. */
export async function findBlogs(q: string, skip: (url: string) => boolean = () => false, file: URL = FILE): Promise<{ n: number; list: Blog[] }> {
  const words = plain(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).slice(0, 6);
  if (!words.length) return { n: 0, list: [] };
  const rx = words.map((w) => new RegExp('(?:^|[^\\p{L}\\p{N}])' + w, 'u')), best: [number, Blog][] = [];
  let n = 0, rest = '';
  const test = (l: string) => {
    const low = plain(l); if (!words.every((w) => low.includes(w))) return;
    const [name, url, about, tags] = l.split('\t'), f = [name, about, tags].map(plain); let score = 0;
    for (const r of rx) { const s = (r.test(f[0]) ? 4 : 0) + (r.test(f[1]) ? 2 : 0) + (r.test(f[2]) ? 1 : 0); if (!s) return; score += s; }
    if (skip(url)) return;
    n++; best.push([score, { name, url, about }]);
    if (best.length > SHOW * 10) { best.sort((a, b) => b[0] - a[0]); best.length = SHOW; }
  };
  for await (const c of fs.createReadStream(file).pipe(zlib.createGunzip()).setEncoding('utf8')) { const l = (rest + c).split('\n'); rest = l.pop()!; l.forEach(test); }
  if (rest) test(rest);
  return { n, list: best.sort((a, b) => b[0] - a[0]).slice(0, SHOW).map((b) => b[1]) };
}

export interface Site { n: string; u: string; h: string; w: string; d: string; i: string; week: number; lang: string }
/** The wider web, asked only when a person presses the button. Feedly's terms: keep its order, and keep what it features. Anything else silent for four months is left out. */
export async function findSites(q: string, skip: (url: string) => boolean = () => false, get = fetchBuffer): Promise<Site[]> {
  const j = JSON.parse((await get('https://cloud.feedly.com/v3/search/feeds?count=100&query=' + encodeURIComponent(q), { cap: 2 * 1024 * 1024, accept: 'application/json' })).body.toString('utf8'));
  const seen = new Set<string>(), old = Date.now() - 120 * 86400000, str = (v: unknown, n: number) => line(typeof v === 'string' ? v : '', n);
  return (Array.isArray(j?.results) ? j.results : []).flatMap((r: Record<string, unknown>) => {
    const u = secure(String(r.feedId || '').replace(/^feed\//, '')), n = str(r.title, 100);
    if (!u || !n || seen.has(u) || skip(u) || (!r.featured && !(Number(r.lastUpdated) > old)) || /^https:\/\/news\.google\./.test(u)) return [];
    seen.add(u); const w = secure(String(r.website || '')) || new URL(u).origin;
    return [{ n, u, h: new URL(w).hostname.replace(/^www\./, ''), w, d: str(r.description, 160), i: secure(String(r.iconUrl || r.visualUrl || '')), week: Math.round(Number(r.velocity) || 0), lang: str(r.language, 2) }];
  }).slice(0, 60);
}
