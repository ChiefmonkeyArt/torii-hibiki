// newslist.ts — the built-in list of news sources (ADR-0020). Every entry is a
// newsroom or writer that reports, picked by hand; politics is never a reason
// to be in or out. Anything else can still be added by its address.
// GPL-3.0-or-later.

/** Where a feed's stories belong when nothing better says so. nat: news about the outlet's own country. life: sport, culture and lifestyle. '' : read it from the story. */
export type Sec = 'bitcoin' | 'nostr' | 'nat' | 'world' | 'business' | 'tech' | 'opinion' | 'life' | '';
export interface Listed {
  key: string; name: string; /** b Bitcoin, n Nostr, t TV and radio, p newspaper, i independent, c podcast */ kind: string; x?: string; c: string; site: string;
  feeds: [Sec, string][];
  /** Feeds read instead when only Bitcoin and Nostr stories are wanted. */ bn?: string[];
  /** Follow only Bitcoin and Nostr stories unless the owner changes it. */ only?: boolean;
  /** Followed from the start. */ on?: boolean;
  /** Stories must be at an address like this: some feeds mix in partner sites. */ own?: RegExp;
}
const s = (key: string, name: string, kind: string, c: string, site: string, feeds: [Sec, string][], more: Partial<Listed> = {}): Listed => ({ key, name, kind, c, site, feeds, ...more });
const bbc = (p: string) => `https://feeds.bbci.co.uk/news/${p}rss.xml`;
const g = (p: string) => `https://www.theguardian.com/${p}/rss`;
const yahoo = (t: string) => `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${t}&region=US&lang=en-US`;

export const LIST: Listed[] = [
  s('bitcoin-magazine', 'Bitcoin Magazine', 'b', 'US', 'bitcoinmagazine.com', [['bitcoin', 'https://bitcoinmagazine.com/feed']], { on: true }),
  s('optech', 'Bitcoin Optech', 'b', 'WW', 'bitcoinops.org', [['bitcoin', 'https://bitcoinops.org/feed.xml']], { on: true }),
  s('rage', 'The Rage', 'b', 'WW', 'therage.co', [['bitcoin', 'https://www.therage.co/rss/']], { on: true }),
  s('nobs', 'No BS Bitcoin', 'b', 'WW', 'nobsbitcoin.com', [['bitcoin', 'https://www.nobsbitcoin.com/rss/']], { on: true }),
  s('bitcoin-news', 'Bitcoin News', 'b', 'US', 'bitcoinnews.com', [['bitcoin', 'https://bitcoinnews.com/feed/']]),
  s('atlas21', 'Atlas21', 'b', 'IT', 'atlas21.com', [['bitcoin', 'https://atlas21.com/feed/']]),
  s('protos', 'Protos', 'b', 'UK', 'protos.com', [['business', 'https://protos.com/feed/']], { on: true, only: true }),
  s('coindesk', 'CoinDesk', 'b', 'US', 'coindesk.com', [['business', 'https://www.coindesk.com/arc/outboundfeeds/rss/']], { only: true }),
  s('the-block', 'The Block', 'b', 'US', 'theblock.co', [['business', 'https://www.theblock.co/rss.xml']], { only: true }),
  s('decrypt', 'Decrypt', 'b', 'US', 'decrypt.co', [['tech', 'https://decrypt.co/feed']], { only: true }),
  s('nostr-compass', 'Nostr Compass', 'n', 'WW', 'nostrcompass.org', [['nostr', 'https://nostrcompass.org/en/newsletters/feed.xml']], { on: true }),
  s('bm-nostr', 'Bitcoin Magazine: Nostr', 'n', 'US', 'bitcoinmagazine.com', [['nostr', 'https://bitcoinmagazine.com/tags/nostr/feed']], { on: true }),

  s('ft', 'Financial Times', 'p', 'UK', 'ft.com', [['', 'https://www.ft.com/rss/home'], ['business', 'https://www.ft.com/markets?format=rss'], ['business', 'https://www.ft.com/bitcoin?format=rss']], { on: true, only: true, bn: ['https://www.ft.com/bitcoin?format=rss'] }),
  s('yahoo-finance', 'Yahoo Finance', 'i', 'US', 'finance.yahoo.com', [['business', yahoo('%5EGSPC')], ['business', yahoo('%5EFTSE')], ['business', yahoo('BTC-USD')]], { on: true, only: true, bn: [yahoo('BTC-USD'), yahoo('MSTR')], own: /^https:\/\/(uk\.)?finance\.yahoo\.com\/(\S*\/article\/|news\/)/ }),
  s('bloomberg', 'Bloomberg', 't', 'US', 'bloomberg.com', [['business', 'https://feeds.bloomberg.com/markets/news.rss'], ['business', 'https://feeds.bloomberg.com/crypto/news.rss']], { only: true, bn: ['https://feeds.bloomberg.com/crypto/news.rss', 'https://feeds.bloomberg.com/markets/news.rss'] }),
  s('wsj', 'The Wall Street Journal', 'p', 'US', 'wsj.com', [['world', 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews'], ['business', 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain']]),
  s('economist', 'The Economist', 'p', 'UK', 'economist.com', [['world', 'https://www.economist.com/latest/rss.xml']]),
  s('cnbc', 'CNBC', 't', 'US', 'cnbc.com', [['', 'https://www.cnbc.com/id/100003114/device/rss/rss.html'], ['business', 'https://www.cnbc.com/id/10001147/device/rss/rss.html']]),

  s('bbc', 'BBC News', 't', 'UK', 'bbc.co.uk', [['', bbc('')], ['nat', bbc('uk/')], ['world', bbc('world/')], ['business', bbc('business/')], ['tech', bbc('technology/')]], { on: true }),
  s('sky', 'Sky News', 't', 'UK', 'news.sky.com', [['', 'https://feeds.skynews.com/feeds/rss/home.xml'], ['nat', 'https://feeds.skynews.com/feeds/rss/uk.xml'], ['world', 'https://feeds.skynews.com/feeds/rss/world.xml']], { on: true }),
  s('gbnews', 'GB News', 't', 'UK', 'gbnews.com', [['nat', 'https://www.gbnews.com/feeds/news.rss'], ['nat', 'https://www.gbnews.com/feeds/politics.rss']], { on: true }),
  s('channel4', 'Channel 4 News', 't', 'UK', 'channel4.com', [['nat', 'https://www.channel4.com/news/feed']]),
  s('stv', 'STV News', 't', 'UK', 'news.stv.tv', [['nat', 'https://news.stv.tv/feed']]),
  s('guardian', 'The Guardian', 'p', 'UK', 'theguardian.com', [['', g('uk')], ['nat', g('uk-news')], ['world', g('world')], ['business', g('uk/business')], ['tech', g('uk/technology')], ['opinion', g('uk/commentisfree')]], { on: true, bn: [g('technology/bitcoin')] }),
  s('telegraph', 'The Telegraph', 'p', 'UK', 'telegraph.co.uk', [['', 'https://www.telegraph.co.uk/rss.xml']]),
  s('mail', 'Daily Mail', 'p', 'UK', 'dailymail.co.uk', [['nat', 'https://www.dailymail.co.uk/news/index.rss']]),
  s('unherd', 'UnHerd', 'i', 'UK', 'unherd.com', [['opinion', 'https://unherd.com/feed/']], { on: true }),
  s('spiked', 'Spiked', 'i', 'UK', 'spiked-online.com', [['opinion', 'https://www.spiked-online.com/feed/']]),
  s('novara', 'Novara Media', 'i', 'UK', 'novaramedia.com', [['nat', 'https://novaramedia.com/feed/']], { on: true }),
  s('byline', 'Byline Times', 'i', 'UK', 'bylinetimes.com', [['nat', 'https://bylinetimes.com/feed/']]),
  s('declassified', 'Declassified UK', 'i', 'UK', 'declassifieduk.org', [['nat', 'https://www.declassifieduk.org/feed/']]),

  s('cnn', 'CNN', 't', 'US', 'cnn.com', [['', 'https://www.cnn.com/sitemap/news.xml']], { on: true }),
  s('fox', 'Fox News', 't', 'US', 'foxnews.com', [['', 'https://moxie.foxnews.com/google-publisher/latest.xml']]),
  s('npr', 'NPR', 't', 'US', 'npr.org', [['', 'https://feeds.npr.org/1001/rss.xml']]),
  s('nyt', 'The New York Times', 'p', 'US', 'nytimes.com', [['', 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml'], ['world', 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml'], ['business', 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml'], ['tech', 'https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml']], { on: true }),
  s('free-press', 'The Free Press', 'i', 'US', 'thefp.com', [['opinion', 'https://www.thefp.com/feed']]),
  s('reason', 'Reason', 'i', 'US', 'reason.com', [['opinion', 'https://reason.com/latest/feed/']], { on: true }),
  s('democracy-now', 'Democracy Now', 'i', 'US', 'democracynow.org', [['nat', 'https://www.democracynow.org/democracynow.rss']]),
  s('intercept', 'The Intercept', 'i', 'US', 'theintercept.com', [['nat', 'https://theintercept.com/feed/?rss']]),
  s('zerohedge', 'ZeroHedge', 'i', 'US', 'zerohedge.com', [['business', 'https://cms.zerohedge.com/fullrss2.xml']]),
  s('ars', 'Ars Technica', 'i', 'US', 'arstechnica.com', [['tech', 'https://feeds.arstechnica.com/arstechnica/index']], { on: true }),
  s('404', '404 Media', 'i', 'US', '404media.co', [['tech', 'https://www.404media.co/rss/']], { on: true }),
  s('verge', 'The Verge', 'i', 'US', 'theverge.com', [['tech', 'https://www.theverge.com/rss/index.xml']]),

  s('aljazeera', 'Al Jazeera', 't', 'QA', 'aljazeera.com', [['world', 'https://www.aljazeera.com/xml/rss/all.xml']], { on: true }),
  s('dw', 'DW', 't', 'DE', 'dw.com', [['world', 'https://rss.dw.com/rdf/rss-en-all']], { on: true }),
  s('tagesschau', 'Tagesschau', 't', 'DE', 'tagesschau.de', [['nat', 'https://www.tagesschau.de/index~rss2.xml']]),
  s('euronews', 'Euronews', 't', 'EU', 'euronews.com', [['world', 'https://www.euronews.com/rss']]),
  s('lemonde', 'Le Monde in English', 'p', 'FR', 'lemonde.fr', [['', 'https://www.lemonde.fr/en/rss/une.xml']]),
  s('rte', 'RTE', 't', 'IE', 'rte.ie', [['nat', 'https://www.rte.ie/feeds/rss/?index=/news/']]),
  s('elpais', 'El País', 'p', 'ES', 'elpais.com', [['nat', 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada']]),
  s('global-ca', 'Global News', 't', 'CA', 'globalnews.ca', [['nat', 'https://globalnews.ca/feed/']]),
  s('abc-au', 'ABC News', 't', 'AU', 'abc.net.au', [['', 'https://www.abc.net.au/news/feed/51120/rss.xml']]),
  s('rnz', 'RNZ', 't', 'NZ', 'rnz.co.nz', [['nat', 'https://www.rnz.co.nz/rss/national.xml']]),
  s('hindu', 'The Hindu', 'p', 'IN', 'thehindu.com', [['', 'https://www.thehindu.com/feeder/default.rss']]),
  s('scmp', 'South China Morning Post', 'p', 'HK', 'scmp.com', [['world', 'https://www.scmp.com/rss/91/feed']]),
  s('straits', 'The Straits Times', 'p', 'SG', 'straitstimes.com', [['world', 'https://www.straitstimes.com/news/world/rss.xml']]),
  s('maverick', 'Daily Maverick', 'i', 'ZA', 'dailymaverick.co.za', [['nat', 'https://www.dailymaverick.co.za/dmrss/']]),
  s('folha', 'Folha de S.Paulo', 'p', 'BR', 'folha.uol.com.br', [['nat', 'https://feeds.folha.uol.com.br/emcimadahora/rss091.xml']]),

  s('pod-wbd', 'What Bitcoin Did', 'c', 'UK', '', [['bitcoin', 'https://feeds.fountain.fm/UZSKQcrOnhqYS1JopxGg']], { x: 'b' }),
  s('pod-rhr', 'Rabbit Hole Recap', 'c', 'US', '', [['bitcoin', 'https://feeds.fountain.fm/0EAzqUaM4qqanDr1qNuK']], { x: 'b' }),
  s('pod-tftc', 'TFTC', 'c', 'US', '', [['bitcoin', 'https://feeds.fountain.fm/ZwwaDULvAj0yZvJ5kdB9']], { x: 'b' }),
  s('pod-compass', 'Nostr Compass Podcast', 'c', 'WW', '', [['nostr', 'https://podcast.nostrcompass.org/rss.xml']], { x: 'n' }),
  s('pod-bbc', 'BBC Global News Podcast', 'c', 'UK', '', [['world', 'https://podcasts.files.bbci.co.uk/p02nq0gn.rss']]),
  s('pod-newscast', 'Newscast, BBC', 'c', 'UK', '', [['nat', 'https://podcasts.files.bbci.co.uk/p05299nl.rss']]),
  s('pod-gb', 'Off the Record, GB News', 'c', 'UK', '', [['nat', 'https://feeds.acast.com/public/shows/6af1b7e6ce118fd5b566f527']]),
  s('pod-cnn', 'CNN 5 Things', 'c', 'US', '', [['', 'https://feeds.megaphone.fm/WMHY2007701094']]),
  s('pod-npr', 'Up First, NPR', 'c', 'US', '', [['', 'https://feeds.npr.org/510318/podcast.xml']]),
  s('pod-daily', 'The Daily, New York Times', 'c', 'US', '', [['', 'https://feeds.simplecast.com/Sl5CSM3S']]),
];

/** Each outlet's own square icon. One without an entry shows its first letter. */
export const ICONS: Record<string, string> = {
  '404': 'https://storage.ghost.io/c/0f/76/0f76b548-bc58-4f25-abc3-3f5ebca07da4/content/images/size/w256h256/format/png/2023/08/favicon-3.svg',
  aljazeera: 'https://aljazeera.com/apple-touch-icon.png',
  ars: 'https://cdn.arstechnica.net/wp-content/uploads/2016/10/cropped-ars-logo-512_480-300x300.png',
  bbc: 'https://static.files.bbci.co.uk/core/website/assets/static/icons/touch/bbc/touch-icon-48.22318ec16e.png',
  'bitcoin-magazine': 'https://cdn-ileamcn.nitrocdn.com/BngESKHdyFjXuZbvyAhEMmtQtwLKSKkU/assets/images/optimized/rev-846bf38/bitcoinmagazine.com/wp-content/uploads/2024/09/cropped-Bitcoin-Magazine-glyph-black-01-180x180.png',
  'bitcoin-news': 'https://bitcoinnews.com/apple-icon.png?79a9602116f5e460',
  bloomberg: 'https://bloomberg.com/apple-touch-icon.png',
  'bm-nostr': 'https://cdn-ileamcn.nitrocdn.com/BngESKHdyFjXuZbvyAhEMmtQtwLKSKkU/assets/images/optimized/rev-846bf38/bitcoinmagazine.com/wp-content/uploads/2024/09/cropped-Bitcoin-Magazine-glyph-black-01-180x180.png',
  byline: 'https://bylinetimes.com/wp-content/uploads/2026/09/bylinetimes-favicon-BY-2026-327x327.png',
  channel4: 'https://www.channel4.com/apple-touch-icon.png',
  cnbc: 'https://cnbc.com/apple-touch-icon.png',
  cnn: 'https://www.cnn.com/media/sites/cnn/apple-touch-icon.png',
  declassified: 'https://declassifieduk.org/apple-touch-icon.png',
  decrypt: 'https://cdn.decrypt.co/wp-content/themes/decrypt-media/assets/images/favicon-96x96.png',
  'democracy-now': 'https://democracynow.org/apple-touch-icon.png',
  dw: 'https://www.dw.com/images/icons/favicon-120x120.png',
  elpais: 'https://elpais.com/apple-touch-icon.png',
  euronews: 'https://www.euronews.com/apple-touch-icon.png',
  folha: 'https://f.i.uol.com.br/hunting/folha/1/common/icons/apple-touch-icon.png',
  fox: 'https://static.foxnews.com/static/orion/styles/img/fox-news/favicons/apple-touch-icon-57x57.png',
  'free-press': 'https://substackcdn.com/image/fetch/$s_!jNUB!,f_auto,q_auto:good,fl_progressive:steep/https%3A%2F%2Fbucketeer-e05bbc84-baa3-437e-9518-adb32be77984.s3.amazonaws.com%2Fpublic%2Fimages%2F4418840a-9b89-4c7d-bc80-3f112aefd080%2Fapple-touch-icon-57x57.png',
  gbnews: 'https://assets.rebelmouse.io/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpbWFnZSI6Imh0dHBzOi8vYXNzZXRzLnJibC5tcy8zMjYyMTMwMy9vcmlnaW4ucG5nIiwiZXhwaXJlc19hdCI6MTgxNDg2NzYyOX0.IYprghyeE3T3jw0kNaO7OI15smHQyaNF8bdZyegluY8/img.png?width=192&height=192',
  'global-ca': 'https://globalnews.ca/wp-content/themes/shaw-globalnews/_img/pwa/news_square-144.png',
  guardian: 'https://assets.guim.co.uk/static/frontend/icons/homescreen/apple-touch-icon-512.png',
  hindu: 'https://www.thehindu.com/apple-touch-icon.png',
  intercept: 'https://theintercept.com/wp-content/themes/intercept/assets/icons/apple-touch-icon-57x57.png',
  lemonde: 'https://www.lemonde.fr/bucket/resources/front/static/img/logos/pwa-180.png',
  mail: 'https://www.dailymail.com/static/icons/180.png',
  maverick: 'https://www.dailymaverick.co.za/images/favicons/DMmonogram_favicon76px.png',
  nobs: 'https://storage.ghost.io/c/1a/be/1abe4e2e-00d1-468c-8ff7-edc20b535c8e/content/images/size/w256h256/2022/08/Color-logo---no-background-1.png',
  novara: 'https://novaramedia.com/wp-content/themes/novaramedia-com/dist/img/apple-touch-icon.png',
  protos: 'https://protos-media.s3.eu-west-2.amazonaws.com/wp-content/uploads/2022/01/30110137/cropped-protos-favicon-180x180.png',
  rage: 'https://storage.ghost.io/c/4a/3a/4a3a291a-258f-4304-9682-e4fe1bf3ed53/content/images/size/w256h256/2024/05/favicon.png',
  reason: 'https://reason.com/wp-content/uploads/2026/08/cropped-rinsquareRGB-180x180.png',
  rnz: 'https://www.rnz.co.nz/_next/static/media/apple-touch-icon.c1b6993b.png',
  rte: 'https://rte.ie/apple-touch-icon.png',
  scmp: 'https://assets-v2.i-scmp.com/production/icons/scmp-icon-192x192.png',
  spiked: 'https://www.spiked-online.com/wp-content/uploads/fbrfg/apple-touch-icon.png',
  straits: 'https://www.straitstimes.com/favicon.ico',
  stv: 'https://news.stv.tv/wp-content/themes/stvnews/static/images/favicons/apple-touch-icon.png',
  tagesschau: 'https://www.tagesschau.de/resources/assets/image/favicon/apple-icon-57x57.png',
  'the-block': 'https://www.theblock.co/tbco/apple-touch-icon.png',
  unherd: 'https://unherd.com/wp-content/uploads/2019/09/cropped-favicon.jpg?w=180',
  verge: 'https://www.theverge.com/static-assets/icons/apple-touch-icon.png',
  wsj: 'https://wsj.com/apple-touch-icon.png',
};
