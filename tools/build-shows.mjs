#!/usr/bin/env node
// tools/build-shows.mjs — the shows offered in Discover (ADR-0019). Reads each
// feed below once and writes service/src/shows.json: address, name, maker,
// picture, and whether it has video or takes sats. Run by hand when the list
// changes; nothing here runs on a node. GPL-3.0-or-later.
import fs from 'node:fs';
import { open } from '../service/src/safefetch.ts';
import { parseFeed, payees } from '../service/src/podcasts.ts';

const F = 'https://feeds.fountain.fm/', M = 'https://feeds.megaphone.fm/', S = 'https://feeds.simplecast.com/', B = 'https://podcasts.files.bbci.co.uk/', P = 'https://serve.podhome.fm/rss/';
const TOPICS = {
  Bitcoin: [F + 'UZSKQcrOnhqYS1JopxGg', F + 'ZwwaDULvAj0yZvJ5kdB9', F + 'jju8hH7aXnP0afzXN7GS', F + '0EAzqUaM4qqanDr1qNuK', F + 'VV0f6IwusQoi5kOqvNCx', F + 'sokYhfsuGnDIQ10FLdqm', F + 'paBeJqepFBns3bT2OAtC', 'https://anchor.fm/s/7d083a4/podcast/rss', 'https://anchor.fm/s/11e95d20/podcast/rss', S + '760kY6cd', S + 'o4qNcl_i', P + '7cd0202b-463c-5b2e-b252-d4845cb71466', 'https://bitcoin-takeover.com/audio/feed.xml', 'https://anchor.fm/s/e82b7a08/podcast/rss'],
  'Nostr and freedom tech': [P + 'c90e609a-df1e-596a-bd5e-57bcc8aad6cc', F + 'xRzQd3loNa0ItnvWXcOz', F + 'OIYZniSDb9jd3Pb78CpF', F + 'ntIyDREiJKDyaKWYXbiq', P + '23c0e268-b6a5-4ae7-b73a-1bb0cf853978', F + 'BXFW5ku8MS7KtGBDSino', P + 'c0be02f5-0e88-59a3-84cb-b76041a83264', 'https://feeds.podcastindex.org/pc20.xml', 'https://feeds.transistor.fm/techlore-surveillance-report', 'https://podcast.darknetdiaries.com', 'https://feeds.jupiterbroadcasting.com/lup', M + 'techhut', 'https://feeds.noagendaassets.com/noagenda.xml'],
  Creative: [S + 'BqbsxVfO', 'https://feed.songexploder.net/SongExploder', 'https://feed.20k.org', 'https://feeds.feedburner.com/DesignMattersWithDebbieMillman', 'https://feeds.soundcloud.com/users/soundcloud:users:698800785/sounds.rss', 'https://rss.introcast.io/929743897/feeds.megaphone.fm/TPG2212080179', S + 'Th_jdOag', 'https://scriptnotes.libsyn.com/rss', 'https://feeds.acast.com/public/shows/f6a980f6-3f5c-482b-9da0-1b92892998da', 'https://feeds.acast.com/public/shows/5f243899beb8e05834e414d6', 'https://feeds.acast.com/public/shows/18dcd5db-f898-42c6-ab31-3a1853c1a645', 'https://feed.articlesofinterest.club/', 'https://feeds.feedburner.com/themothpodcast'],
  'Popular worldwide': [M + 'GLT1412515089', M + 'QCD2752074976', 'https://rss2.flightcast.com/xmsftuzjjykcmqwolaqn6mdn', 'https://lexfridman.com/feed/podcast/', M + 'hubermanlab', M + 'modernwisdom', M + 'WWO7410387571', M + 'jessemichels', M + 'thispastweekend', S + 'UCwaTX1J', S + 'hNaFxXpO', S + 'qm_9xx0g', S + 'mKn_QmLS'],
  'Stories and drama': [S + 'byk9wCEi', 'https://feeds.acast.com/public/shows/b6085bcd-3542-4a43-b6a8-021e3fd251b8', M + 'wolf359radio', 'https://www.thisamericanlife.org/podcast/rss.xml', 'https://feeds.feedburner.com/radiolab', 'https://snap.feed.snapjudgment.org', 'https://feeds.libsyn.com/65267/rss'],
  'Games and sci-fi': [S + 'cYQVc__c', S + 'LXz4Q9rJ', S + '6WD3bDj7', M + 'ROOSTER8838278962', 'https://clarkesworldmagazine.com/?feed=podcast', S + 'Urk3897_', M + 'trashtaste', 'https://audioboom.com/channels/5081747.rss', 'https://anchor.fm/s/238d77c8/podcast/rss'],
  'Science and ideas': ['https://rss.libsyn.com/shows/604590/destinations/5264190.xml', S + '4T39_jAj', B + 'b00snr0w.rss', S + 'FO6kxYGj', S + 'kwWc0lhf', M + 'sciencevs', B + 'b006qykl.rss', M + 'QCD6036500916', 'https://api.substack.com/feed/podcast/69345.rss'],
  History: [M + 'GLT4787413333', 'https://feeds.feedburner.com/dancarlin/history?format=xml', 'https://anchor.fm/s/101adcf44/podcast/rss', B + 'p07mdbhg.rss', 'https://revolutionspodcast.libsyn.com/rss', 'https://access.acast.com/rss/c939f8d1-c4bc-478e-8bb9-e5343f9a7ab5', 'https://access.acast.com/rss/f2925f7a-eb08-471a-9958-387cb5ee6353/default'],
  'Mainstream news': [B + 'p02nq0gn.rss', 'https://www.theguardian.com/news/series/todayinfocus/podcast.xml', M + 'WMHY2007701094', M + 'ESP8447327256', 'https://podcastfeeds.nbcnews.com/msnbc-rachel-maddow', S + '54nAGcIl', 'https://feeds.npr.org/510318/podcast.xml', B + 'p05299nl.rss'],
};
// Shows whose video is only on YouTube: their channel. Watch lists those videos as links.
const YT = { [M + 'jessemichels']: 'UCuG2KzrIMe3qoNcuDVpwnXw' };
const out = [];
for (const [topic, urls] of Object.entries(TOPICS)) {
  const shows = await Promise.all(urls.map(async (url) => {
    try {
      const { res } = await open(url, { timeout: 20000, maxRedirects: 8 });
      if (res.statusCode !== 200) throw new Error('HTTP ' + res.statusCode);
      const parts = []; for await (const c of res) parts.push(c);
      const f = parseFeed(Buffer.concat(parts).toString('utf8')), late = f.eps.slice(0, 5);
      console.log(topic, '|', f.title, '|', f.eps.length, '|', new Date(f.eps[0]?.date * 1000).toISOString().slice(0, 10), '|', (Buffer.concat(parts).length / 1e6).toFixed(1) + ' MB', '|', payees(late[0]?.value || f.value) ? 'sats' : '');
      return { url, title: f.title, by: f.author, art: f.art, video: late.some((e) => e.video), sats: !!payees(late[0]?.value || f.value), yt: YT[url] };
    } catch (e) { console.log('LEFT OUT', url, e.message); return null; }
  }));
  out.push([topic, shows.filter(Boolean)]);
}
fs.writeFileSync(new URL('../service/src/shows.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
