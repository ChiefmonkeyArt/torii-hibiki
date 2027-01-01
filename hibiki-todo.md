# Hibiki — Master TODO

> Source of truth for Hibiki tasks. Continuum, Quest and Base tasks live in their own repos.

### Active tasks

- **HIBIKI-WARM-LOOK (v0.2.27, on Kobo since 31 December):** the owner checks the new look on their computer.
- **HIBIKI-DESKTOP-KEYS (v0.2.29):** once installed, the owner tries J, K, R, `?` and Escape, and opens the wallet box.
- **HIBIKI-CIRCLE-LIST (v0.2.30):** once installed, the owner tries the groups, the list and a reply in Circle.
- **HIBIKI-PODCASTS-ACCEPT (v0.2.31):** once installed, the owner follows a show, plays it, switches to Video and moves between tabs. Read the service's memory a day later (limit 320 MB).
- **HIBIKI-GROUPS-ACCEPT (v0.2.34):** once installed, the owner opens Groups, reads a group, joins one and posts with the Chiefmonkey key.
- **HIBIKI-PRIVATE-ACCEPT (v0.2.35):** once installed, the owner saves a copy of `/etc/hibiki/cordn.env` in their password manager, reconnects the signer once, turns on private groups, and tries one with a friend (ADR-0022). Automatic backups and the copy away from Kobo came in v0.2.36 (ADR-0023): without `cordn.env` in the password manager, the copy away from Kobo cannot be opened.
- **HIBIKI-INVITE-ACCEPT (v0.2.38):** once installed, the owner sends the invite link of a private group to one team member and lets them in. This is the first real use of the link on cordn.net.
- **HIBIKI-MARMOT, where it stands:** mockups shown to the owner on 2027-01-01, waiting for a yes. joining White Noise groups works in the test; making them does not (progress log, 2027-01-01). So the first version should join and chat, not make groups. Mockups and an ADR come first.
- **HIBIKI-MARMOT (next):** White Noise and other Marmot groups in the same Groups page, beside public and Cordn groups, so people see every group they have joined in one place and choose what they like (owner, 2027-01-01). First a test away from Kobo: marmot-ts is alpha and not audited, and White Noise has been reported to refuse its key packages. Then mockups and an ADR.
- **HIBIKI-NEWS-FRONT-ACCEPT (v0.2.32):** once installed, the owner opens News, follows and filters a few sources, adds one by address and reorders the front page; then (v0.2.33) opens a source's page and follows and unfollows it there. Read the service's memory a day later (limit 320 MB).
- **HIBIKI-PODCASTS-SATS-ACCEPT (v0.2.37):** once installed, the owner fills Your List in Discover, posts a comment, sends one small real zap and streams for ten minutes. Then check whether Fountain shows the comment, and read the service's memory a day later (limit 320 MB).
- **HIBIKI-WIDE-LAYOUT:** mockups first, then the owner chooses. Circle is done in v0.2.30. Lead pictures fill a 1366 by 680 screen; at 1920 the bar is full width but the content stops at about 1,320; pictures open at about 360 pixels, never full size; a profile shows its details twice and stacks its Zap and Copy buttons.
- **HIBIKI-PRESS-ACCEPT (v0.2.21):** the owner checks one-press repost, like, reply and quote, with the signer set to always allow each kind for Hibiki.
- **HIBIKI-EMOJI-INSTALL (v0.2.24, installed 17:25 GMT on 30 December):** the owner tries one emoji, one sticker and one added pack.
- **HIBIKI-ZAP-ACCEPT (v0.2.5):** the owner zaps a real post with a small amount, once with a WebLN wallet (Alby) and once by scanning the QR, and checks the bolt total updates. v0.2.6 accepts wallets that ignore the NIP-57 description hash (Primal) with the amount still checked; such zaps may not show as paid automatically. Note any wallet that fails, with the message shown.
- **HIBIKI-ONETAP-ACCEPT (v0.2.7):** connect an NWC wallet (Primal Wallet, Alby Hub or Alby Go, Zeus or Coinos; Wallet of Satoshi has no NWC) on Your signal, with the signer set to auto-sign kind 9734. Check: a tap zaps 21 sats at once (v0.2.21), a second device sees the wallet after sign-in, comment like and zap work, a zap past the daily total asks first, and the divider width survives a reload.
- **HIBIKI-STORE-ACCEPT (v0.2.11, migration done):** the v0.2.11 deploy moved the tag table (446.6 MB to 208.4 MB, 282,457 rows dropped); the v0.2.12 deploy compacted again after the engagement prune (208.5 MB to 134.1 MB, 75,654 events, 203,384 tag rows, 6,551.9 MB free). The v0.2.13 deploy found nothing to compact (140.1 MB, 75,479 events, 202,887 tag rows). After a restart the service log shows `store: N deletions replayed` once any are stored. Feed, replies, highlights and zap totals still fill. Later options in ADR-0004: index only the tag names Hibiki queries, integer event ids in `event_tags`.
- **HIBIKI-NEWS-ACCEPT (v0.2.12):** after the deploy, News shows real articles only (no videos, repositories, shops or sign-up pages), one card per article, a lead card with a picture, and "N in your circle" with the best comment; Watch shows "Shared videos" with real titles; the Dev strip lists code links. The service log shows `links <site>: ...` lines only for failures. If a non-article gets through or a real one is missing, add its host to the lists in `service/src/links.ts`.
- **HIBIKI-NEWS-2-ACCEPT (v0.2.13):** after the deploy, check on a computer: stories from several outlets show "N outlets" and list the others in the panel (and no unrelated stories are folded together); Top, Latest, Most discussed and Follows only change the list; topic chips filter; "Hide <site>" removes a site and Undo under Your sites brings it back; "Trust <site>" lifts it; "+N more" opens all comments; opened stories dim; "N new since your last visit" appears on the next visit; titles show accents (no `&ouml;`) and no site name tail such as " - Apollo News" (v0.2.14); shop pages such as Proof of Ink no longer appear (v0.2.14). Each section's file loads once on first open with no errors.
- **HIBIKI-P1-ACCEPT:** a week of real use on a computer to tune the default weights and spam features.
- **HIBIKI-P4-RELAY-ADR (later):** a Torii Suite ADR for the additive relay write rule (accept 30382/30383 from bound service keys) before P4.

### Next (P1 polish, v0.2.x)

- Live streams (kind 30311) in Watch with a "live" badge.
- Search box: search loaded posts; later node-side search.
- A wallet request that every relay refuses (`OK` false) waits the full 45 seconds. `nwcTransport.send` already has the refusal and could say so at once.
- Quarantine bucket for low spam-score posts (visible on request).

### Backlog

- Layout and branding (mockups first), private messages and group chat, in Hibiki's own project.
- Hibiki as an optional app in the Plebeian installer, for nodes such as chiefmonkey.art (needs its own ADR).
- P2 private taste (sealed signals) · P3 optional embeddings · P4 publish assertions · P5 peer cooperation + FIPS · P6 mounts/interop (see `docs/roadmap.md`).
- Align the owner→node binding with the node-relay binding if it is finalised first.

### Done
- HIBIKI-EMOJI-UPLOAD: the 184 pictures are on five Blossom servers (2 missing on nostr.download, not linked there), 2026-12-30.
- HIBIKI-FOOTPRINT-INSTALL: v0.2.23 is running on Kobo, 2026-12-30.

- v0.2.30: Circle as groups, a list and the whole post.
- v0.2.29: keys, readable text and a clearer wallet box.
- HIBIKI-LANGUAGE: v0.2.28 installed on Kobo 2026-12-31; the service is TypeScript.
- HIBIKI-WALLET-WAIT: the owner's Cashu wallet is connected and zaps are "pretty instant", 2026-12-31.
- HIBIKI-MEMORY-CHECK: 146 MB, peak 175, own memory 64 MB on v0.2.28, 2026-12-31. New target in ADR-0017.
- v0.2.28: the service is TypeScript, checked in strict mode; all that runs on a server is built.
- HIBIKI-WARM-INSTALL: v0.2.27 installed on Kobo 2026-12-31.
- HIBIKI-WALLET-INSTALL: v0.2.26 installed on Kobo 2026-12-30.
- v0.2.26: a wallet request is sent once its relays are listening, not after a fixed 2.5 seconds.
- v0.2.25: ADR-0015 accepted; the tests include a type check of the service, no change to what runs.
- v0.2.24: ADR-0014 accepted; emoji picker, stickers, emoji packs from Nostr, update notice for open tabs.
- v0.2.23: ADR-0013 accepted; lower memory use, one built file, pictures in their own process.
- HIBIKI-QUOTE-INSTALL: v0.2.22 installed on Kobo 2026-12-30.
- v0.2.22: the Quote box opens empty again.
- HIBIKI-PRESS-INSTALL: v0.2.21 installed on Kobo 2026-12-30.
- v0.2.21: ADR-0012 accepted; one press publishes, zaps within the limits are paid at once.
- HIBIKI-BAR-INSTALL: v0.2.20 installed on Kobo 2026-12-30.
- v0.2.20: ADR-0011 accepted; share buttons on the bar, speech bubble on Reply, optional no-question reposts.
- HIBIKI-SHARE-INSTALL: v0.2.19 installed on Kobo 2026-12-30; the owner's first repost was published.
- v0.2.19: ADR-0010 accepted; lower memory use, share menu on every post, full profile in the right-hand column, Caddy reloaded only when needed.
- HIBIKI-NAMES-INSTALL: v0.2.18 installed on Kobo 2026-12-30.
- v0.2.18: ADR-0009 accepted; missing names looked up, silent relays skipped, profile menu with sign-out.
- HIBIKI-SIGNER-INSTALL: v0.2.17 installed on Kobo 2026-12-30.
- v0.2.17: the installer copies `web/*.mjs`; the installed layout is tested.
- v0.2.16: ADR-0008 accepted; sign in with any NIP-46 signer on phone or desktop, messages carried by the node.
- HIBIKI-KOBO-INSTALL: v0.2.15 installed on Kobo 2026-12-30.
- v0.2.15: ADR-0007 accepted; Caddy installer, no Torii Base, optional node relay, private Node when needed, old deploy access removed.
- HIBIKI-P0 (v0.1.0) preview card. HIBIKI-ADR-ACCEPT: ADR-0001 revision 4 and the event model accepted 2026-10-27. HIBIKI-P1 build (v0.2.0). v0.2.1: image fallback for CPUs without x86-64-v2 (the v0.2.0 install on chiefmonkey.art rolled back cleanly because sharp could not load); installed on chiefmonkey.art. v0.2.2: every reply in the right panel in priority order, replies from anyone in the peek, free extractive TL;DR for news links, in-place likes (no page jump), optional no-confirm likes. v0.2.2 installed on chiefmonkey.art. v0.2.3: Watch preview frames (imeta poster or a frame loaded through the node) and a viewport-sized player with the post, actions and replies beside it. v0.2.3 installed on chiefmonkey.art. v0.2.4: ADR-0002 accepted; owner-approved agent deploys (forced-command key, root-owned tag-checking deploy script, manual workflow). HIBIKI-DEPLOY-SETUP: owner ran the v0.2.4 setup 2026-10-27 and the agent status run passed. v0.2.5: zaps through the shell with node-checked invoices and QR/WebLN payment, profile pages, inline replies, fast publish, duplicate-reply collapse. v0.2.8 (ADR-0003): one stored version per replaceable event; installed on chiefmonkey.art, store compacted from 1,005.5 MB to 412.3 MB. v0.2.9: no backup; v0.2.8's 921 MB copy deleted on chiefmonkey.art.
