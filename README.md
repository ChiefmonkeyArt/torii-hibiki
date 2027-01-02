# Hibiki

**What resonates with you.** Hibiki is a personal Nostr discovery feed. It's a standalone Torii napplet that finds people and posts beyond your circle, tuned to your own taste and humour. Torii nodes cooperate to score spam, and their scores are signed and advisory.

Status: **v0.2.44, first working feed.** Today opens on the big story in your circle, with pictures from the posts about it, and its numbers change while you watch. Your circle's original posts, news, video, audio and long reads, gathered by your own node and ranked in your browser. Replies from everyone line up under each post (people you know first, then the most popular), videos show preview frames and play in a big player with the post, actions and replies beside them, and News opens on a front page made from sources you choose (Bitcoin and Nostr first, plus mainstream and alternative outlets from any country, each set to everything or only the subjects you want). Its From your circle page shows only real articles your circle shares: one story per article, a lead card, then a tight list with the site, a one-line TL;DR picked from the article by your node (no AI, no sats), who in your circle shared it and their best comment. One event covered by several outlets is one story, and you can sort, filter by topic or follows only, hide or trust a site, and see what is new since your last visit, all kept in your browser. Shared videos go to Watch and code links to a small Dev strip. Connect a Nostr Wallet Connect wallet and a press on the bolt zaps 21 sats at once, within limits you set. Listen opens on a front page that keeps itself up to date. Listen and Watch follow podcasts: search, queue, chapters, transcripts and video, in one player that stays with you. Groups finds public groups to read and join, with their chat, photos and video, and holds your private chats: Cordn groups, and White Noise groups you were invited to. Images and links come through your node, so outside hosts never see you reading.

## Documents

- [ADR-0001: personalised discovery as a standalone napplet](docs/adr/0001-personalised-discovery.md) — Accepted (revision 4)
- [Node-to-node trust and spam-scoring event model](docs/event-model.md) — Accepted. Reuses NIP-85, NIP-51, NIP-56 and NIP-78, and adds no new kinds
- [ADR-0007: Hibiki runs behind Caddy, without Torii Base](docs/adr/0007-hibiki-on-kobo.md) — Accepted
- [ADR-0008: sign in with any Nostr signer](docs/adr/0008-sign-in-with-any-signer.md) — Accepted
- [ADR-0009: find every name, and plan around silent relays](docs/adr/0009-names-and-silent-relays.md) — Accepted
- [ADR-0010: keep big things out of memory, and let every post be shared](docs/adr/0010-light-memory-and-sharing.md) — Accepted
- [ADR-0011: share buttons sit on the bar, with no menu](docs/adr/0011-share-buttons-on-the-bar.md) — Accepted
- [ADR-0012: one press is the decision](docs/adr/0012-one-press-is-the-decision.md) — Accepted
- [ADR-0013: a small footprint](docs/adr/0013-small-footprint.md) — Accepted
- [ADR-0014: emoji, stickers and packs from Nostr](docs/adr/0014-emoji-and-stickers.md) — Accepted
- [ADR-0015: the service moves to TypeScript](docs/adr/0015-typescript.md) — Accepted
- [ADR-0019: podcasts in Listen and Watch](docs/adr/0019-podcasts.md) — Accepted
- [ADR-0020: a news front page from your own sources](docs/adr/0020-news-front-page.md) — Accepted
- [ADR-0021: groups, starting with public ones](docs/adr/0021-groups.md) — Accepted
- [ADR-0022: Private groups with Cordn](docs/adr/0022-private-groups.md) — Accepted
- [ADR-0023: Automatic backups for private groups](docs/adr/0023-private-group-backups.md) — Accepted
- [ADR-0024: Inviting people who are not here yet](docs/adr/0024-inviting-people.md) — Accepted
- [ADR-0025: Telling people apart when you invite them](docs/adr/0025-who-is-who.md) — Accepted
- [ADR-0026: White Noise groups](docs/adr/0026-white-noise-groups.md) — Accepted
- [ADR-0027: A small graph of sources and people](docs/adr/0027-source-graph.md) — Proposed
- [ADR-0028: Search the open web for sources](docs/adr/0028-search-the-open-web.md) — Accepted
- [ADR-0029: Today finds the big story](docs/adr/0029-today-finds-the-big-story.md) — Accepted
- [Implementation roadmap](docs/roadmap.md) — P0 preview → P6 mount anywhere
- Continuity: [strategy](hibiki-strategy.md), [todo](hibiki-todo.md), [progress](hibiki-progress.md), [handoff](hibiki-handoff.md)

## Principles

- **Standalone:** Hibiki is not part of Continuum, Quest or Base, but any of them can mount it later through `nap-torii-feed@1`.
- **Privacy split:** public compute runs on the node. Private taste stays in the browser and is stored only as sealed ciphertext.
- **Signed advice, not control:** peers' scores are signed and advisory. No single peer can hide anything from you.
- **FIPS first between nodes:** relays and HTTPS stay the universal fallback.
- **Self-contained:** no external fonts, CDNs or trackers.

## How it works

- **Web app** (`web/`): a small trusted shell (`index.html`, `shell.js`) signs you in with your own signer (a browser extension, or any NIP-46 remote signer by app link, QR code or `bunker://` link) and passes on what you press: likes, reposts, replies and posts go out on one press, and zaps are paid at once within your own limits (you can turn a question back on). The feed itself (`napplet.html`, `napplet.js`, `rank.js`) runs in a sandboxed iframe with no network access; it only talks to the shell.
- **Feed service** (`service/`, `hibiki-feed`): a single Node process on loopback. It reads who you follow and where they post (NIP-65), keeps 14 days of their public posts and reactions in SQLite, computes public features (circle, friend-of-friend, reactions, zaps, spam), and proxies images, video and link previews. It relays only events you signed, and carries sealed messages to a remote signer without being able to read them. It holds no keys.
- **Ranking** happens in your browser with your own weights, which never leave it.

## Install on a server with Caddy (owner-run)

You need: Caddy running from `/etc/caddy/Caddyfile` with an `import sites/*.caddy` line, a DNS record for Hibiki's own address, 500 MB of free memory and 2 GB of free disk. If the server has no Node 22.13+, the installer keeps a private copy for Hibiki and leaves the server's Node alone. First install, with your address and npub:

```bash
git clone https://git.plebeian.app/npub1a3um269aaf3u5cy37kuykrrrnsg2pyv7za06pxjduv25lq5sdujs2qmdj6/torii-hibiki.git ~/torii-hibiki && cd ~/torii-hibiki && git checkout v0.2.44 && sudo ./install.sh hibiki.example.com npub1...
```

Updates keep those settings:

```bash
cd ~/torii-hibiki && git fetch --tags && git checkout v0.2.44 && sudo ./install.sh
```

Hibiki is then at `https://<address>/hibiki/`. The installer writes `/apps/hibiki/`, `/etc/hibiki/hibiki.env`, `/var/lib/hibiki`, the sandboxed `hibiki-feed` service and `/etc/caddy/sites/hibiki.caddy`. It checks the whole Caddy setup before anything goes live and puts everything back if a step fails. v0.2.14 is the last version for Torii Base with nginx.

Posts, likes and zaps go to the relays in your own Nostr relay list. To add a relay of the server's own, put `HIBIKI_PRIMARY_RELAY=wss://...` before `./install.sh` (with `sudo env`).

Private groups need a coordinator, which stores locked messages it cannot read. The installer runs one for you, with no open port. Keep a copy of `/etc/hibiki/cordn.env` in your password manager. To turn it off, put `HIBIKI_CORDN=off` before `./install.sh`; to use another one, put its npub there instead.

White Noise groups need no setup on the server. People start them in the free White Noise app and invite you; you join and chat in Hibiki.

To remove it:

```bash
sudo systemctl disable --now hibiki-feed; sudo rm -rf /etc/systemd/system/hibiki-feed.service /etc/caddy/sites/hibiki.caddy /apps/hibiki /etc/hibiki /var/lib/hibiki && sudo systemctl daemon-reload && sudo systemctl reload caddy && sudo userdel hibiki
```

## Develop

```bash
cd service && npm ci && cd ..
HIBIKI_DEV=1 HIBIKI_OWNER=npub1... HIBIKI_SECRET=$(openssl rand -hex 32) HIBIKI_DATA=/tmp/hibiki HIBIKI_ORIGIN=http://127.0.0.1:8790 HIBIKI_PRIMARY_RELAY=wss://relay.example node service/src/server.ts &
node tools/dev-server.mjs   # http://127.0.0.1:8790/hibiki/
```

`HIBIKI_DEV=1` skips sign-in for loopback requests only. Never set it on a server.

Storage windows: `HIBIKI_RETAIN_DAYS` (default 14) for posts and engagement, and `HIBIKI_ENGAGE_DAYS` (default 7) for other people's reactions, reposts and zap receipts; engagement by or about you keeps the longer window. NIP-09 deletions are honoured and kept 90 days (ADR-0004).

## Test

```bash
npm test   # repo checks + service tests (Node 22.18+, after npm ci in service/)
```

## Licence

GPL-3.0-or-later, matching Torii Continuum, Torii Quest, Torii Suite and Plebeian Market. See [LICENSE](LICENSE).
