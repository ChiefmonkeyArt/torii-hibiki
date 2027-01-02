// News (ADR-0020): reading feeds, sorting stories into sections, grouping outlets, filters and the owner's sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { group, machine, makeNews, marks, parseNews, plainUrl, sectionOf, wanted } from '../src/news.ts';
import { ICONS, INFO, INTERESTS, LIST } from '../src/newslist.ts';

const ago = (h) => new Date(Date.now() - h * 3600000).toUTCString();
const item = (site, path, title, h = 1, extra = '') => `<item><title>${title}</title><link>https://${site}/${path}</link><pubDate>${ago(h)}</pubDate><description>About it</description>${extra}</item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>A Paper</title>${items.join('')}</channel></rss>`;
const src = (key, more = {}) => ({ key, name: key.toUpperCase(), kind: 'p', c: 'UK', site: key + '.example', feeds: [['', `https://${key}.example/rss`]], on: true, ...more });

function desk(t, list, pages) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-news-')), asked = [];
  const get = async (url) => { asked.push(url); const b = pages[url]; if (b === undefined) throw new Error('no answer'); return { url, res: Object.assign(Readable.from([Buffer.from(b)]), { statusCode: 200, headers: {} }) }; };
  const pods = { act: async ({ url }) => { if (url.includes('dead')) throw new Error('no answer'); return {}; }, latest: () => [], follows: () => false };
  const news = makeNews({ file: path.join(dir, 'n.db'), signer: { img: (u) => u && '/i/' + u, link: () => 'sig' }, pods, get, list });
  t.after(() => { news.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const view = async (k, o = {}) => news.view(new URLSearchParams({ k, ...o }));
  const ready = async () => { if ((await view('front')).first) await news.act({ op: 'pick', skip: true }); for (let i = 0; i < 200; i++) { const r = await view('front'); if (!r.busy) return r; await new Promise((r) => setTimeout(r, 10)); } throw new Error('still busy'); };
  return { news, view, ready, asked, act: (op, o = {}) => news.act({ op, ...o }) };
}

test('RSS and a news sitemap both give headlines, plain addresses and https pictures', () => {
  const r = parseNews(feed(item('a.example', 'x?utm_source=rss', 'One &amp; two', 1, '<media:content url="http://a.example/p.jpg" type="image/jpeg"/>')));
  assert.equal(r.title, 'A Paper'); assert.equal(r.items[0].title, 'One & two');
  assert.equal(r.items[0].url, 'https://a.example/x'); assert.equal(r.items[0].img, 'https://a.example/p.jpg');
  const m = parseNews('<urlset xmlns:news="n"><url><loc>https://b.example/y</loc><news:news><news:publication><news:name>B</news:name></news:publication><news:publication_date>2026-12-31T10:00:00Z</news:publication_date><news:title>Two</news:title></news:news></url></urlset>');
  assert.equal(m.title, 'B'); assert.equal(m.items[0].title, 'Two');
  assert.throws(() => parseNews('<html></html>'), /not a news feed/);
  assert.equal(plainUrl('https://a.example/x?id=4&utm_medium=x'), 'https://a.example/x?id=4');
});

test('a byline that says a machine wrote it is caught; people are not', () => {
  for (const b of ['AI Editorial Desk', 'Decrypt Agent', 'Written by ChatGPT']) assert.ok(machine(b), b);
  for (const b of ['Aisha Khan', 'Special Agent', 'Al Smith', '']) assert.ok(!machine(b), b);
});

test('sections: a Bitcoin or Nostr headline first, then the topic feed, the address and the labels', () => {
  const s = (o, f = '', k = '') => sectionOf({ url: 'https://a.example/1', title: 'A story', about: '', cats: '', ...o }, f, k);
  assert.equal(s({ title: 'Bitcoin falls' }, 'business'), 'bitcoin'); assert.equal(s({ title: 'A new Nostr app' }), 'nostr');
  assert.equal(s({}, 'world'), 'world'); assert.equal(s({ url: 'https://a.example/business/2' }), 'business');
  assert.equal(s({ url: 'https://a.example/sport/2' }, 'nat'), 'life'); assert.equal(s({}), 'nat');
});

test('filters match whole words only', () => {
  const it = { title: 'Energy bills in Cornwall', about: '', cats: '' };
  assert.ok(wanted(it, '')); assert.ok(wanted(it, 'football, cornwall')); assert.ok(!wanted(it, 'corn')); assert.ok(!wanted(it, 'bn'));
  assert.ok(wanted({ ...it, title: 'Bitcoin rises' }, 'bn'));
});

test('one event is one story; a shared word or two is not enough', () => {
  const t = Math.floor(Date.now() / 1000), row = (src, title, i) => ({ src, title, date: t - i * 60, url: `https://${src}.example/${i}`, sec: 'world', m: marks(title) });
  const g = group([row('a', 'Avalanche buries village in Kashmir, 31 dead', 0), row('b', 'At least 31 dead after avalanche hits Kashmir village', 1), row('c', 'Kashmir leaders meet in Delhi for talks', 2)]);
  assert.deepEqual(g.map((x) => (x.rows || x).length).sort(), [1, 2]);
});

test('skipping the picker reads the starting sources; following, filters, saving and hiding change the page', async (t) => {
  const pages = {
    'https://a.example/rss': feed(item('a.example', 'world/1', 'Avalanche buries village in Kashmir, 31 dead'), item('a.example', 'business/2', 'Bitcoin rises sharply', 2), item('a.example', 'x/3', 'Robot wrote this', 1, '<dc:creator>AI Editorial Desk</dc:creator>')),
    'https://b.example/rss': feed(item('b.example', 'world/9', 'At least 31 dead after avalanche hits Kashmir village', 2)),
    'https://c.example/rss': feed(item('c.example', 'tech/5', 'A new telephone')),
  };
  const d = desk(t, [src('a'), src('b'), src('c', { on: false }), src('dead')], pages);
  assert.deepEqual(await d.view('front'), { first: true }); assert.equal(d.asked.length, 0, 'nothing is fetched before the owner has chosen');
  const r = await d.ready();
  assert.match(r.lead.t, /avalanche/i); assert.equal(r.lead.n.length, 1, 'the other outlet is inside the story');
  assert.equal(r.beside, 'bn'); assert.equal(r.cut.bn[0].t, 'Bitcoin rises sharply'); assert.equal(r.count, 3);
  assert.ok(!JSON.stringify(r).includes('Robot wrote this')); assert.ok(!d.asked.includes('https://c.example/rss'), 'a source nobody follows is not fetched');
  assert.equal((await d.act('follow', { id: 'c', on: true })).list.find((s) => s.id === 'c').f, true);
  assert.equal((await d.view('find', { q: 'telephone' })).list.length, 1);
  await d.act('filter', { id: 'a', words: 'bn' });
  assert.deepEqual((await d.view('src', { s: 'a' })).list.map((s) => s.t), ['Bitcoin rises sharply']);
  const one = (await d.view('find', { q: 'telephone' })).list[0];
  assert.deepEqual((await d.act('save', { id: one.id, on: true })).saved, [one.id]);
  await d.act('follow', { id: 'c', on: false });
  assert.equal((await d.view('saved')).list[0].t, 'A new telephone', 'a saved story stays');
  await d.act('prefs', { mute: 'avalanche', off: ['tech'], order: ['world'], home: 'IE' });
  const f = await d.view('front'); assert.equal(f.prefs.home, 'IE'); assert.equal(f.prefs.order[0], 'world'); assert.ok(!f.on.includes('tech')); assert.ok(!/avalanche/i.test(JSON.stringify([f.lead, f.cut])));
  await assert.rejects(d.act('follow', { id: 'nope', on: true }), /not found/);
});

test('the built-in list: https feeds, one entry per outlet, an own icon or a letter', () => {
  assert.equal(new Set(LIST.map((l) => l.key)).size, LIST.length);
  for (const l of LIST) { assert.ok(l.name && l.c && /^[bntpic]$/.test(l.kind), l.key); for (const u of [...l.feeds.map((f) => f[1]), ...(l.bn || [])]) assert.match(u, /^https:\/\//); }
  for (const [k, u] of Object.entries(ICONS)) { assert.ok(LIST.some((l) => l.key === k), k); assert.match(u, /^https:\/\//); }
});

test('an outlet page works before following, says how often it publishes, and can be followed from there', async (t) => {
  const d = desk(t, [src('a'), src('c', { on: false })], { 'https://a.example/rss': feed(item('a.example', 'x/1', 'One')), 'https://c.example/rss': feed(item('c.example', 'x/1', 'First', 1), item('c.example', 'x/2', 'Second', 3), item('c.example', 'x/3', 'Third', 5)) });
  await d.ready();
  const r = await d.view('src', { s: 'c' });
  assert.equal(r.of.f, false); assert.equal(r.of.day, 3); assert.deepEqual(r.list.map((s) => s.t), ['First', 'Second', 'Third']); assert.equal(r.src.c.n, 'C');
  assert.equal((await d.view('find', { q: 'second' })).list.length, 0, 'looking at an outlet does not put it on your pages');
  await d.act('follow', { id: 'c', on: true });
  assert.equal((await d.view('src', { s: 'c' })).of.f, true); assert.equal((await d.view('find', { q: 'second' })).list.length, 1);
  await assert.rejects(d.view('src', { s: 'nope' }), /not found/);
});

test('every listed outlet says what it is', () => {
  for (const l of LIST) if (l.kind !== 'c') assert.ok(INFO[l.key]?.d, l.key);
  for (const k of Object.keys(INFO)) assert.ok(LIST.some((l) => l.key === k), k);
});

test('sources by subject: every entry has a heading, only the long-listed ones start followed, and left-out sites stay out', () => {
  const alt = LIST.filter((l) => l.g); assert.ok(alt.length > 60);
  for (const l of alt) assert.match(l.g, /^(liberty|anarchy|uk|world|health|tech|culture|grow|land|energy|trades|craft|art)$/, l.key);
  assert.equal(LIST.filter((l) => l.on).length, 22, 'the first visit does not change');
  assert.ok(!/citadelwire|naturalnews|\brt\.com|sputnik/.test(JSON.stringify(LIST)));
});

test('a first culture source switches its section on; switched off again it stays off, and a slow source keeps older stories', async (t) => {
  const d = desk(t, [src('a'), src('m', { on: false, feeds: [['life', 'https://m.example/rss']] }), src('n', { on: false, feeds: [['life', 'https://n.example/rss']] }), src('z', { on: false, slow: true })],
    { 'https://a.example/rss': feed(item('a.example', 'x/1', 'One')), 'https://m.example/rss': feed(item('m.example', 'x/1', 'A record')), 'https://n.example/rss': feed(item('n.example', 'x/1', 'A play')), 'https://z.example/rss': feed(item('z.example', 'x/1', 'Long ago', 24 * 30)) });
  assert.ok(!(await d.ready()).on.includes('life'));
  await d.act('follow', { id: 'm', on: true }); assert.ok((await d.view('front')).on.includes('life'));
  await d.act('prefs', { off: ['life'] }); await d.act('follow', { id: 'n', on: true }); assert.ok(!(await d.view('front')).on.includes('life'));
  await d.act('follow', { id: 'z', on: true }); assert.equal((await d.view('src', { s: 'z' })).list.length, 1);
});

test('interests: five listed sources each, none twice, and the starting 22 are only for Skip', () => {
  const all = INTERESTS.flatMap((i) => i.s); assert.equal(INTERESTS.length, 16); assert.equal(new Set(all).size, all.length);
  for (const i of INTERESTS) { assert.equal(i.s.length, 5, i.k); for (const k of i.s) assert.ok(LIST.some((l) => l.key === k), k); }
});

test('the picker follows what is ticked, stops what is unticked and leaves every other source alone', async (t) => {
  const list = [src('bbc'), src('guardian', { on: false }), src('ft', { only: true }), src('rage', { kind: 'b', only: true, on: false }), src('quietus', { on: false, feeds: [['life', 'https://quietus.example/rss']] }), src('other', { on: false }), src('pod-mises', { kind: 'c', on: false, feeds: [['', 'https://dead.example/pod']] })];
  const d = desk(t, list, { 'https://guardian.example/rss': feed(item('guardian.example', 'x/1', 'One')) });
  const p = await d.view('pick'); assert.equal(p.first, true); assert.deepEqual(p.list.find((i) => i.k === 'main').s.map((s) => s.id), ['bbc', 'guardian', 'ft']);
  const on = async () => (await d.view('set')).list.filter((s) => s.f).map((s) => s.id + (s.w ? ':' + s.w : '')).sort();
  await assert.rejects(d.act('pick', { ids: ['nope'] }), /at least one/); assert.equal((await d.view('front')).first, true);
  assert.deepEqual(await on(), [], 'opening News settings adds nothing');
  const r = await d.act('pick', { ids: ['guardian', 'ft', 'rage', 'quietus', 'pod-mises', 'nope'], drop: ['bbc'] });
  assert.deepEqual(r, { n: 4, missed: ['POD-MISES'] });
  assert.deepEqual(await on(), ['ft', 'guardian', 'quietus', 'rage:bn'], 'the starting sources are not added');
  assert.ok((await d.ready()).on.includes('life')); assert.equal((await d.view('front')).first, undefined);
  await d.act('follow', { id: 'other', on: true }); await d.act('filter', { id: 'ft', words: 'bn' });
  assert.equal((await d.view('pick')).first, false);
  await d.act('pick', { ids: ['bbc', 'ft'], drop: ['guardian'] });
  assert.deepEqual(await on(), ['bbc', 'ft:bn', 'other', 'quietus', 'rage:bn'], 'an own choice of stories is kept');
});

test('a feed that writes its author as "address (name)" shows the name', () => {
  assert.equal(parseNews(feed(item('a.example', 'x', 'One', 1, '<author>desk@a.example(Ann Field)</author>'))).items[0].by, 'Ann Field');
});

test('following one source by hand before answering the picker follows that one only', async (t) => {
  const d = desk(t, [src('a'), src('b')], { 'https://a.example/rss': feed(item('a.example', 'x/1', 'One')) });
  const r = await d.act('follow', { id: 'a', on: true }); assert.deepEqual(r.list.filter((s) => s.f).map((s) => s.id), ['a']);
  assert.equal((await d.view('front')).count, 1); assert.equal((await d.view('pick')).first, false);
});
