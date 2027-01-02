# ADR-0020: News becomes a front page made from your own sources

- **Status:** Accepted. The owner approved the layout and the build on 2026-12-31
- **Date:** 2026-12-31
- **Ships in:** v0.2.32
- **Extends:** ADR-0005 (circle news). Its rules stay for stories the circle shares
- **Depends on:** ADR-0019 (podcasts) for the player

## The problem

News showed only articles the circle shared in the last 72 hours. The owner wants a real, personal news site: Bitcoin and Nostr first, plus mainstream and alternative outlets from any country, chosen by each person.

## The decision

1. **The front page is built from sources you follow.** Bitcoin and Nostr sit beside the main story. Every section can be moved or switched off. Life and sport (sport, culture and health) is off until switched on.
2. **News settings is at the bottom of the left navigation:** Find sources, Following, Front page, and words to hide.
3. **Sources are RSS or Atom feeds,** or a news sitemap where a site has no working feed (CNN).
4. **Anyone can add a source** by pasting a site, feed or podcast address, or importing an OPML list. It is marked "Added by you".
5. **The first visit asks what matters to you** (the interest picker, below). Skip starts with a spread of 22 sources, so the page is never empty. Podcasts are left to the owner, because following one also puts it in Listen.
6. **Your country has its own section.** It starts as the United Kingdom.
7. **News podcasts use the Listen player.** They are not a second podcast system.
8. **Stories open at the publisher.** Hibiki shows the headline, short description and picture the feed supplies. It does not copy the article.
9. **Your sources stay on your node.** Nothing about them is posted to Nostr.
10. **Circle news stays,** as its own page, as a front page section, and on any story the circle shared.

## What counts as genuine

The owner's words: "not spammy sites, AI driven news sites, but real human being powered sites".

- The built-in list is picked by hand: newsrooms and writers that report. Politics is never a reason to be in or out, and there are no left, right or trust scores.
- A story whose byline says a machine wrote it is dropped, such as "AI Editorial Desk" or "Decrypt Agent".
- TFTC's articles are not listed, because 28 of the 30 in its feed were signed by "TFTC Newsdesk" rather than a person. Its podcast is.
- **Limit:** machine text that does not say so cannot be spotted reliably. The about pages of 14 smaller outlets were opened; the larger ones were not checked one by one.

## The By subject list (v0.2.41 as "Alternative", approved by the owner on 2027-01-01)

The owner asked for a starter list of alternative news, health and culture, listed but switched off.

- **Find sources gets an Alternative choice** with seven headings. Every added source starts unfollowed; the 22 sources followed from the start do not change. Sources already listed also appear under their heading.
- **The same rule for machine-written news.** Citadel Wire is left out because AI agents write its stories, and Natural News because its founder uses his own AI model for articles. TFTC's articles stay out, as above.
- **RT and Sputnik are left out.** Their owners are under UK sanctions that restrict some online services; whether that covers Hibiki needs legal advice.
- **Left out for now:** Mercola refuses our fetcher, Dr Malcolm Kendrick last posted on 3 November 2026, and The Canary's feed held only lifestyle and travel promotion.
- **Mises Institute** refuses our fetcher, so its articles are listed as the podcast that reads them aloud.
- **Health sources carry a note** that they often disagree with mainstream medical advice.
- **Following a first culture or health source switches on its section,** which starts off, or its stories would not show.
- **A source that publishes less than weekly is marked slow** and keeps 60 days of stories, not 7.

## The interest picker (v0.2.42)

The owner asked for a dynamic way to find the most relevant sources, for Bitcoiners, libertarians, farmers and electricians among others, with the mainstream still there.

- **Two steps.** Choose from sixteen interests, then see five sources for each and untick any you do not want. A name opens its page, and Back keeps your ticks. Nothing is fetched or followed until you press Follow.
- **News settings has it as "Choose by interest".** It follows what is ticked and stops what is unticked among the sources it shows. Every other source, and any choice of stories already made, stays. Nodes already set up do not see it unasked.
- **Ten sources were added for Land and food, and Trades and repair:** Farmers Guardian, Agriland, The Lunatic Farmer, Small Farm Future, Barn Raiser, Electrical Contracting News, EC&M, JLC, Contractor and iFixit. Their feeds and who runs them were checked on 2027-01-01. Their stories go in the sections there already are.
- **Left out:** Modern Farmer, Professional Electrician and Professional Builder.
- **Thirty more were added for Permaculture, Renewable energy, Makers and craft, and Art and design.** Twenty are in the picker, the rest in Find sources. Feeds checked on 2027-01-02. Growing, craft and art stories mostly go in Life, now called "Life, craft and sport"; energy goes in Technology.
- **Names say what a subject is for, not what it is against (owner, 2027-01-02).** "Alternative" became "By subject", "Counter-culture" became "Community and mutual aid", "Liberty" became "Freedom and peace", "Alternative health" became "Natural health". The sources did not change, and each source's own page still says plainly what it is. The health note stays.
- **Communities and podcasts too (owner, 2027-01-02: these subjects have huge communities).** Fifteen more: three organisations, three public forums and nine podcasts. They are in By subject, not in the picker. Forums say that posts are by members, and stay out of the top stories. Permies has no feed we could find, Reddit refuses our fetcher, and DIY Solar Forum posts too much for a front page.
- **Left out on 2027-01-02:** American Craft Council, because its feed titles held what looks like injected script. Heritage Crafts, Crafts Council, Permaculture Association and Permaculture Research Institute have no feed we could find.
- **The interests are a list in `newslist.ts`.** Choices stay on the node. Nothing is learned from reading; suggestions and shared lists are separate, later decisions.

## Sorting stories

1. Bitcoin or Nostr in the headline puts a story in that section.
2. Otherwise the publisher's own topic feed decides, then the story's address, then its labels. A story with none of these is national news.
3. Each source can be set to everything, only Bitcoin and Nostr, or only chosen words. Words match whole words in the headline, description and labels.
4. The Financial Times, Yahoo Finance, Bloomberg, Protos and similar start on Bitcoin and Nostr only. Where a publisher has a Bitcoin feed it is read as well. For Yahoo Finance only its own newsroom's articles count, not partner sites.

## One story, several outlets

Headlines are compared by their rarer words. A headline joins a group only when it shares at least three with the first one there; two groups join only when two pairs of headlines match. Bitcoin stories never join others. When unsure, two stories. Only outlets you follow appear, because no others are fetched.

## A page for each source (v0.2.33)

Opening a source shows what it is, its type and country, since when, who runs it, how often it publishes and its own stories, with Follow and the choice of stories beside its name. It works before following, so a source can be judged first. How often is a pace over the days its feed covers, because some feeds hold only a day.

These facts ship in `newslist.ts` and nothing is looked up when a page opens. They were checked on 2026-12-31 against outlets' own pages and Wikipedia, and Wikidata for a few dates. Wikidata was out of date on several owners. What could not be established is left out. For a source the owner adds, the page uses the site's own description. **Owners change: check the list again before a release that touches it.**

## How the node fetches news

- Through the existing safe fetcher: https only, public addresses only, 8 MB at most.
- Pictures go through the signed image proxy. Publishers do not see the reader until a story is opened.
- Every 14 minutes, or every 3 hours for a source that has failed for a day, and only when changed where the publisher supports that check. A source nobody follows is fetched only when its page is opened, at most once every 14 minutes, and stays off the front page and out of search.
- 7 days of headlines are kept; 60 days for Bitcoin, Nostr, slow and filtered sources, which publish less. Saved stories stay until removed.
- `/var/lib/hibiki/news.db` holds sources, order and saved stories. It is not a cache.

## Sizes

The page is two parts, each under 8 KB. The limit for all page files goes from 72 to 80 KB (ADR-0006); the first load is unchanged. With every listed source on, the first read took about 4 seconds and gave about 2,150 stories. The whole service, built and limited as on a node, peaked at 182 MB and settled at 136 MB (limit 320).

## Left out

Reuters, AP, France 24, NHK, Politico Europe, The Register, The Spectator, CBC, ITV and The Independent gave no usable feed from our test server. They can be added when one works.
