// Podcasts (ADR-0019): reading feeds, the shelf (following, place, queue, favourites) and streamed video lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { makePodcasts, parseCaptions, parseFeed, seconds, words } from '../src/podcasts.ts';
import { rewriteHls } from '../src/proxy.ts';

const item = (n, extra = '') => `<item><title>Episode ${n} &amp; more</title><guid>g${n}</guid><pubDate>${new Date(Date.now() - n * 86400000).toUTCString()}</pubDate><itunes:duration>1:02:03</itunes:duration><description><![CDATA[<p>Hello</p><script>bad()</script><p>World</p>]]></description><enclosure url="https://cdn.example/${n}.mp3" type="audio/mpeg" length="1"/>${extra}</item>`;
const VIDEO = ['360', '720', '1080'].map((h) => `<podcast:alternateEnclosure type="video/mp4" height="${h}"><podcast:source uri="https://cdn.example/${h}.mp4"/></podcast:alternateEnclosure>`).join('');
const SPLIT = '<podcast:value type="lightning"><podcast:valueRecipient name="Host" type="lnaddress" address="host@example.com" split="98"/><podcast:valueRecipient name="App" type="lnaddress" address="app@example.com" split="2"/></podcast:value>';
const feed = (items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>A Show</title><itunes:author>Someone</itunes:author><itunes:image href="https://cdn.example/a.jpg"/>${SPLIT}${items.join('')}</channel></rss>`;
const URL1 = 'https://show.example/feed';

function shelf(t, answer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-pod-')), asked = [];
  const get = async (url, o) => { asked.push(o.headers || {}); const a = answer(url, o); return { url, res: Object.assign(Readable.from(a.body ? [Buffer.from(a.body)] : []), { statusCode: a.status || 200, headers: a.headers || {} }) }; };
  const pods = makePodcasts({ file: path.join(dir, 'p.db'), signer: { img: (u) => u && '/i/' + u, media: (u) => u && '/m/' + u }, cache: { get: async () => null, put: async () => {} }, get, read: async () => ({ body: Buffer.from('{}') }) });
  t.after(() => { pods.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const view = (k, id) => pods.view(new URLSearchParams(id ? { k, id } : { k }));
  return { pods, asked, view, act: (op, o = {}) => pods.act({ op, ...o }) };
}

test('a feed gives its episodes, plain-text notes, a 720p video and the payment split', () => {
  const f = parseFeed(feed([item(1, VIDEO), item(2)]));
  assert.equal(f.title, 'A Show'); assert.equal(f.eps.length, 2);
  const e = f.eps[0];
  assert.equal(e.title, 'Episode 1 & more'); assert.equal(e.dur, 3723); assert.equal(e.video, 'https://cdn.example/720.mp4');
  assert.match(e.about, /Hello[\s\S]*World/); assert.doesNotMatch(e.about, /bad|</);
  assert.deepEqual(JSON.parse(f.value).map((p) => p.split), [98, 2]);
  assert.throws(() => parseFeed('<html><body>no</body></html>'), /not a podcast feed/);
  assert.equal(seconds('90'), 90); assert.equal(seconds('x'), 0); assert.equal(words('a<br>b').includes('<'), false);
});

test('captions become timed lines', () => {
  const c = parseCaptions('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nFirst words\n\n01:00:05.000 --> 01:00:06.000\n' + 'x'.repeat(230) + '\n\n01:00:09.000 --> 01:00:10.000\nLater\n');
  assert.equal(c[0][0], 1); assert.match(c[0][1], /^First words/); assert.equal(c.at(-1)[1], 'Later');
});

test('a streamed video keeps one size, 720p or the nearest below, and every address goes through the node', () => {
  const sign = (u) => '/m/' + u;
  const master = (hs) => '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="audio/x.m3u8"\n' + hs.map((h) => `#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1x${h},AUDIO="a"\n${h}/v.m3u8`).join('\n');
  const out = rewriteHls(master([1080, 360, 720]), 'https://v.example/p/master.m3u8', sign);
  assert.match(out, /URI="\/m\/https:\/\/v\.example\/p\/audio\/x\.m3u8"/); assert.match(out, /^\/m\/https:\/\/v\.example\/p\/720\/v\.m3u8$/m);
  assert.doesNotMatch(out, /1080|360/);
  assert.match(rewriteHls(master([1080, 480]), 'https://v.example/m', sign), /480\/v/);
  assert.equal(rewriteHls('#EXTM3U\n#EXTINF:4,\ns1.ts\n', 'https://v.example/p/v.m3u8', sign), '#EXTM3U\n#EXTINF:4,\n/m/https://v.example/p/s1.ts\n');
});

test('following, queue, place and favourites', async (t) => {
  const s = shelf(t, () => ({ body: feed([item(1), item(2), item(3)]) }));
  let h = await s.act('follow', { url: URL1, on: true });
  assert.equal(h.shows.length, 1); assert.equal(h.counts.new, 3);
  const show = h.shows[0].id, [a, b, c] = (await s.view('new')).eps.map((e) => e.id), q = (x) => x.queue.map((e) => e.id ?? e);
  await s.act('queue', { id: a }); await s.act('queue', { id: b });
  assert.deepEqual(q(await s.act('queue', { id: c, next: true })), [c, a, b], 'play next goes first');
  assert.deepEqual(q(await s.act('queue', { id: c })), [a, b, c], 'adding again moves it');
  assert.deepEqual(q(await s.act('order', { ids: [b, c, a] })), [b, c, a]);
  assert.deepEqual(q(await s.act('play', { id: b })), [c, a], 'what plays leaves the queue');
  assert.deepEqual(q(await s.act('queue', { id: b })), [c, a], 'and cannot be queued behind itself');
  await s.act('place', { id: a, pos: 600, dur: 3700 }); await s.act('fav', { id: a, on: true });
  h = await s.act('follow', { id: show, on: false });
  assert.equal(h.counts.new, 0);
  const e = (await s.view('fav')).eps[0];
  assert.equal(e.id, a); assert.equal(e.pos, 600, 'unfollowing keeps favourites and place');
  await assert.rejects(s.act('fav', { id: 'nope', on: true }), /not found/); await assert.rejects(s.act('zap'), /unknown action/);
});

test('an unchanged feed is not downloaded again, and a file from another app imports', async (t) => {
  let n = 0;
  const s = shelf(t, () => (n++ ? { status: 304 } : { body: feed([item(1)]), headers: { etag: '"v1"' } }));
  const real = Date.now;
  await s.act('follow', { url: URL1, on: true });
  try { Date.now = () => real() + 2 * 3600e3; await s.pods.tick(); } finally { Date.now = real; }
  assert.equal(s.asked.length, 2); assert.equal(s.asked[1]['if-none-match'], '"v1"');
  assert.equal((await s.view('home')).shows[0].error, null); assert.equal((await s.view('new')).eps.length, 1);
  const r = await s.act('opml', { text: '<opml><body><outline text="B" xmlUrl="https://b.example/rss"/><outline text="none"/></body></opml>' });
  assert.equal(r.added, 1); assert.equal(r.shows.length, 2);
  await assert.rejects(s.act('opml', { text: 'hello' }), /no shows found/);
  await s.pods.tick(); await new Promise((r) => setTimeout(r, 50));
});

test('the page cannot reach private addresses through a feed', async (t) => {
  const s = shelf(t, () => ({ body: '' }));
  await assert.rejects(s.act('follow', { url: 'file:///etc/passwd', on: true }), /not a feed address/);
});

test('Discover offers shows by topic, and a press follows one at once while its feed is still being read', async (t) => {
  let go; const held = new Promise((r) => { go = r; });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-pod-'));
  const pods = makePodcasts({ file: path.join(dir, 'p.db'), signer: { img: (u) => u && '/i/' + u, media: (u) => u }, cache: { get: async () => null, put: async () => {} }, read: async () => ({ body: Buffer.from('{}') }),
    get: async (url) => { await held; return { url, res: Object.assign(Readable.from([Buffer.from(feed([item(1)]))]), { statusCode: 200, headers: {} }) }; } });
  t.after(() => { pods.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { topics } = await pods.view(new URLSearchParams({ k: 'offers' })), s = topics[0][1][0];
  assert.equal(topics[0][0], 'Bitcoin'); assert.match(s.art, /^\/i\//);
  const h = await pods.act({ op: 'follow', url: s.url, id: s.id, on: true });
  assert.deepEqual([h.shows[0].id, h.shows[0].topic, h.shows[0].wait, h.reading], [s.id, 'Bitcoin', true, 1]);
  go(); await new Promise((r) => setTimeout(r, 60));
  const d = await pods.view(new URLSearchParams({ k: 'home' })); assert.deepEqual([d.reading, d.counts.new, d.shows[0].topic], [0, 1, 'Bitcoin']);
  assert.equal((await pods.act({ op: 'follow', url: s.url, id: s.id, on: false })).shows.length, 0);
});

test('Home offers one new episode per show, what you started, and five shows you do not follow', async (t) => {
  const s = shelf(t, () => ({ body: feed([item(1), item(2), item(3)]) }));
  await s.act('follow', { url: URL1, on: true });
  let f = await s.view('front');
  assert.equal(f.just.length, 1); assert.equal(f.just[0].more, 2); assert.equal(f.ids.length, 3); assert.ok(f.at > 0);
  assert.equal(f.daily.length, 5); assert.equal(new Set(f.daily.map((x) => x.topic)).size, 5, 'five topics');
  assert.deepEqual((await s.view('front')).daily, f.daily, 'the same all day');
  await s.act('place', { id: f.just[0].id, pos: 60, dur: 100 });
  const g = await s.view('front');
  assert.equal(g.on[0].id, f.just[0].id); assert.notEqual(g.just[0].id, f.just[0].id, 'a started episode moves to Carry on');
  assert.equal(s.pods.byGuid('g2').title, 'Episode 2 & more'); assert.equal(s.pods.byGuid('nope'), null);
});

test('a show with its videos on YouTube lists them as links, without Shorts', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hibiki-pod-')), asked = [];
  const entry = (u, n) => `<entry><title>${n} &amp; more</title><link rel="alternate" href="${u}"/><published>2026-12-30T23:05:30+00:00</published><media:group><media:thumbnail url="https://i1.ytimg.com/vi/x/hq.jpg"/></media:group></entry>`;
  const pods = makePodcasts({ file: path.join(dir, 'p.db'), signer: { img: (u) => u && '/i/' + u, media: (u) => u }, cache: { get: async () => null, put: async () => {} },
    get: async (url) => ({ url, res: Object.assign(Readable.from([Buffer.from(feed([item(1)]))]), { statusCode: 200, headers: {} }) }),
    read: async (u) => { asked.push(u); return { body: Buffer.from(/youtube/.test(u) ? '<feed>' + entry('https://www.youtube.com/watch?v=abc', 'Long') + entry('https://www.youtube.com/shorts/def', 'Short') + entry('https://evil.example/watch?v=1', 'Other') + '</feed>' : '<meta property="og:title" content="A Show \u2022 An episode \u2022 Listen on Fountain"/><meta property="og:image" content="https://cdn.example/a.jpg"/>') }; } });
  t.after(() => { pods.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const url = 'https://feeds.megaphone.fm/jessemichels', vid = () => pods.view(new URLSearchParams({ k: 'vid' }));
  await pods.act({ op: 'follow', url, on: true }); await new Promise((r) => setTimeout(r, 60));
  const { yt } = await vid();
  assert.deepEqual(yt.map((v) => [v.title, v.url, v.art]), [['Long & more', 'https://www.youtube.com/watch?v=abc', '/i/https://i1.ytimg.com/vi/x/hq.jpg']]);
  const { shows } = await pods.view(new URLSearchParams({ k: 'home' }));
  await pods.act({ op: 'follow', id: shows[0].id, on: false }); assert.equal((await vid()).yt.length, 0, 'gone when unfollowed');
  assert.deepEqual(await pods.linked('https://fountain.fm/episode/abc'), { url: 'https://fountain.fm/episode/abc', show: 'A Show', title: 'An episode', art: '/i/https://cdn.example/a.jpg' });
  asked.length = 0; assert.equal(await pods.linked('https://evil.example/episode/abc'), null); assert.equal(asked.length, 0, 'only the two known sites are read');
});
