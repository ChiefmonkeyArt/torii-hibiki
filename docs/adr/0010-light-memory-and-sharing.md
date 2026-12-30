# ADR-0010: Keep big things out of memory, and let every post be shared

- **Status:** Accepted. The owner asked for these changes on 30 December 2026
- **Date:** 2026-12-30
- **Ships in:** v0.2.19
- **Changed by:** ADR-0011 (decision 3: the buttons sit on the bar, with no menu)
- **Builds on:** ADR-0001 (the browser talks only to Hibiki), ADR-0006 (page size limits), ADR-0007 (Kobo), ADR-0009 (follow lists)

## The problem

1. On Kobo, v0.2.18 reached 298 MB of its 320 MB limit. Past that limit the server stops the service. Two causes: all 840 follow lists sat in memory together (about 100 MB), and several large pictures were converted at the same moment (one can need 100 MB while it is open).
2. Posts could be reposted in some places only, and could not be quoted or linked to from anywhere.
3. Every update reloaded Caddy, which serves the whole of Kobo. A reload can hang while connections are open.

## The decision

1. **Store events as they arrive.** An answer from a relay is saved piece by piece, never collected first. Follow lists stay on disk and are read one at a time.
2. **Convert one picture at a time.** Up to four download meanwhile. The service settings ask the system to hand freed picture memory back at once.
3. **One Share button on every kind of post.** Repost, Quote post, Copy link and Copy Nostr address. News stories offer a new post about the story, or its link. Reposts and quotes show what will be sent and then need the owner's signature, as replies do.
4. **Hibiki's server builds the link.** Reposts follow NIP-18 (kind 6 for notes, kind 16 for everything else), quotes carry a `q` tag, and articles use their lasting address. A post its author marked as protected is referred to but not copied.
5. **Copied links open on njump.me,** an open-source page that shows any Nostr post without an account. Hibiki itself never contacts it. The Nostr address is offered beside it for people with their own app.
6. **Caddy is reloaded only when Hibiki's site file changed.**
7. **Code comments are not sent to browsers.** The installer leaves them out, which keeps all page files inside the 42 KB of ADR-0006 with sharing and the fuller profile added. The size test measures the same files.

## What it costs

- The first view of a page full of new pictures fills in a little more slowly. Converted pictures are kept, so the next view is not affected.
- "In your circle follow them" is counted from the stored follow lists each time a profile opens.
- People who open a copied link visit njump.me, which then sees their address. They can use the Nostr address instead.
