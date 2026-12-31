# ADR-0017: Computers first: keys, readable text and a clearer wallet box

- **Status:** Accepted. The owner asked for it on 31 December 2026: "Build v0.2.29 with the keyboard fixes, larger text and clearer wallet box"
- **Date:** 2026-12-31
- **Ships in:** v0.2.29

## The problem

Hibiki is designed and judged on laptops and desktops first. Reply opened a post without placing the cursor, Escape did not close the side panel, some text was 10.5 to 12.5 pixels, and the words said "tap". The wallet box went quiet for up to 45 seconds when a wallet did not answer.

## The decision

1. **Keys:** J and K move between posts, Enter opens, R replies, `/` searches, `?` lists them, Escape closes one thing at a time. They do nothing while you type or while a box is open. **Zap and like have no key:** a zap spends sats and a like publishes at once (ADR-0012), so a slip on the keyboard must not do either.
2. **An unsent reply keeps its panel.** Escape, opening another post by key or click, and searching all leave a panel with a half-written reply as it is, and say so. The close button and the section names still leave it.
3. **No text is smaller than 13 pixels.** A test checks it.
4. **The wallet box says what it is waiting for** and gives up when the wallet has not answered within 20 seconds; finding the wallet first can take up to 5 more. Payments still wait 45 seconds, because a payment that looks failed too early could be paid twice. A new link is tried before it is kept: if it fails, the wallet you had stays. The pasted link is hidden, because it can spend sats.
5. **Phones keep working** with the same page. They do not get the keyboard list, and Reply does not open their keyboard over the conversation.

## Memory target

The old target was a peak below 150 MB. That counts files the system keeps in memory only while there is room. The new target is Hibiki's own memory below 100 MB, with the total well under the 320 MiB limit. On 31 December v0.2.28 used 64 MB of its own, 146 MB in total and 175 MB at its peak.

## Not in this release

Layout changes for wide screens wait for mockups and the owner's choice.
