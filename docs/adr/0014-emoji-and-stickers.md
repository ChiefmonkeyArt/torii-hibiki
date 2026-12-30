# ADR-0014: Emoji, stickers and packs from Nostr

- **Status:** Accepted. The owner approved the mockups and a 50 KB page limit on 30 December 2026
- **Date:** 2026-12-30
- **Ships in:** v0.2.24
- **Changes:** ADR-0006 (all napplet files together: 42 KB becomes 50 KB, gzip)

## The problem

Hibiki had no emoji picker, showed other people's custom emoji as `:codes:`, and had no stickers. Also, a tab left open kept running the old program after an update, so a fixed fault still appeared.

## The decision

1. **One picker,** opened from a smile button beside every text box: Recent, Standard, Bitcoin, Nostr and Stickers, with search. It is its own part (`web/sec-emoji.js`), downloaded on the first press.
2. **Standard emoji are drawn by the reader's own device.** No emoji font is downloaded.
3. **Custom emoji follow NIP-30.** A post carries an `emoji` tag for each code it uses. Codes are shown as pictures in posts, replies and quotes only when the post names the picture.
4. **A sticker is a picture in the post:** its link, plus an `imeta` tag with size, hash and description. There is no agreed Nostr standard for stickers, and a plain picture shows in every client.
5. **Bundled pictures:** five Bitcoin symbols drawn for Hibiki, and 16 faces and 163 stickers from herecomesbitcoin.org, which offers them open source and free of licence. They are 2 MB on the node and are not part of the page. File names are their SHA-256.
6. **Links in posts use several Blossom servers,** one per picture, never Primal. Hibiki knows its own pictures by their hash and shows them from the node, so they work even if a server is gone. The 184 pictures were uploaded on 2026-12-30 to nostr.download, nostrcheck.me, 24242.io, blossom.yakihonne.com and blossom.data.haus, and every link Hibiki makes was fetched and matched its hash. nostr.download holds 182: it refused two as copies of pictures it already has, and neither is linked there.
7. **Packs from Nostr (kind 30030)** are searched by name and added with one press. They are kept in `emoji.json` in the data folder, at most 30 packs of 300. The first use adds one Nostr pack and the packs on the owner's own emoji list. Hibiki does not change that public list.
8. **All pack pictures come through the node's picture proxy,** so their hosts never see the reader.
9. **An open tab checks for a new version** every 5 minutes and when it is looked at. A hidden tab with nothing typed reloads itself; otherwise a small notice offers Reload. It asks once for each version.
10. **The share part is fetched 3 seconds after the page opens,** so the first Repost or Quote press never waits for it (seen once at 2 seconds on a busy machine).

## Not included

- **Pepe pictures are not bundled.** Their author, Matt Furie, enforces his copyright. Anyone can add such a pack from Nostr themselves.
- Custom emoji in names, and emoji reactions.

## What it costs

- The first use of the picker downloads about 3 KB of program and the emoji list.
- A search for packs asks relays at most once an hour.
- People reading elsewhere fetch the sticker from the Blossom server in the link, as with any picture on Nostr.
