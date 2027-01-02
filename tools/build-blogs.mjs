#!/usr/bin/env node
// Builds service/src/blogs.tsv.gz, the blogs Hibiki can search by subject (ADR-0028).
// Reads Kagi's open Small Web list (MIT), then each blog's feed once, for its name, its own
// description and the subjects it writes about. No posts are kept. Run by hand:
//   node tools/build-blogs.mjs [notes.jsonl]
// The notes file lets a stopped run carry on. GPL-3.0-or-later.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseNews } from '../service/src/news.ts';

const LIST = 'https://raw.githubusercontent.com/kagisearch/smallweb/main/smallweb.txt', NOTES = process.argv[2] || '/tmp/blogs.jsonl', YEAR = 370 * 86400;
const notes = () => (fs.existsSync(NOTES) ? fs.readFileSync(NOTES, 'utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
const clean = (s) => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

async function look(u) {
  const r = { u };
  try {
    const a = await fetch(u.replace(/^http:/, 'https:'), { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Hibiki blog list builder' } });
    if (a.status !== 200) throw Error('http ' + a.status);
    const x = (await a.text()).slice(0, 600000), f = parseNews(x), at = x.search(/<(item|entry)[\s>]/i), head = at < 0 ? x : x.slice(0, at);
    Object.assign(r, { t: clean(f.title).slice(0, 120), d: clean(head.match(/<(description|subtitle|tagline)[^>]*>([\s\S]*?)<\/\1>/i)?.[2]).slice(0, 300), n: f.items.length, at: Math.max(0, ...f.items.map((i) => i.date || 0)),
      h: f.items.slice(0, 12).map((i) => i.title.slice(0, 110)), c: [...new Set(f.items.slice(0, 20).flatMap((i) => String(i.cats || '').split('|')).filter(Boolean))].slice(0, 20) });
  } catch (e) { r.e = String(e.message).slice(0, 80); }
  return r;
}

const DULL = new Set('the and for with from how what why this that your you are not new about uncategorized blog post posts general misc news article articles all day week part more some when can out into one get was has have its his her they their but just like than then now will who which over using use first after back two don january february march april may june july august september october november december com www http https html amp nbsp quot'.split(' '));
const words = (s, n) => s.toLowerCase().match(new RegExp(`[\\p{L}\\p{N}]{${n},20}`, 'gu')) || [];
function row(x) {
  if (x.e || !x.n || (x.at && x.at < Date.now() / 1000 - YEAR)) return [];
  const url = x.u.replace(/^http:/, 'https:');
  let name = clean(x.t).replace(/\s*\b(RSS feed|RSS|Atom feed|feed)$/i, '').replace(/^(Posts on|Recent content (in \w+ )?on|Comments on)\s+/i, '').replace(/^[\s\-|:]+|[\s\-|:]+$/g, '').slice(0, 80);
  if (!name || /^(posts|blog|home|untitled)$/i.test(name)) name = new URL(url).hostname.replace(/^www\./, '');
  let about = clean(x.d); if (/^(recent (content|posts)|the latest.*posts)/i.test(about) || about.toLowerCase() === name.toLowerCase()) about = ''; if (about.length > 118) about = about.slice(0, 117) + '\u2026';
  const had = new Set(words(name + ' ' + about, 3)), count = new Map(), tally = (l, n) => { for (const w of new Set(l)) count.set(w, (count.get(w) || 0) + n); };
  for (const c of x.c) tally(words(clean(c), 3), 2);
  for (const t of x.h) tally(words(clean(t), 4), 1);
  const tags = [...count].filter(([w, n]) => n > 1 && !DULL.has(w) && !had.has(w) && !/^\d+$/.test(w)).sort((a, b) => b[1] - a[1]).slice(0, 14).map((a) => a[0]);
  return [[name, url, about, tags.join(' ')].map((s) => s.replace(/[\t\n\r]/g, ' ')).join('\t')];
}

const done = new Set(notes().map((x) => x.u)), all = [...new Set((await (await fetch(LIST)).text()).split('\n').map((s) => s.trim()).filter((s) => /^https?:\/\//.test(s)))], todo = all.filter((u) => !done.has(u));
// One blog from each host in turn, so no server gets a burst.
const hosts = new Map(); for (const u of todo) { const k = new URL(u).hostname.split('.').slice(-2).join('.'); hosts.set(k, [...(hosts.get(k) || []), u]); }
const line = [...hosts.values()].flatMap((l) => l.map((u, i) => [i, u])).sort((a, b) => a[0] - b[0]).map((a) => a[1]), out = fs.createWriteStream(NOTES, { flags: 'a' });
let i = 0; await Promise.all(Array.from({ length: 200 }, async () => { while (i < line.length) { out.write(JSON.stringify(await look(line[i++])) + '\n'); if (i % 1000 === 0) console.log(i, 'of', line.length); } }));
await new Promise((ok) => out.end(ok));
const rows = [...new Map(notes().flatMap((x) => row(x).map((r) => [r.split('\t')[1], r]))).values()].sort(), z = zlib.gzipSync(rows.join('\n') + '\n', { level: 9 });
fs.writeFileSync(new URL('../service/src/blogs.tsv.gz', import.meta.url), z);
console.log(all.length, 'listed,', rows.length, 'kept,', (z.length / 1e6).toFixed(2), 'MB'); process.exit(0);
