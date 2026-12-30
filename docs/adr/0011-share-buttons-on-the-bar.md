# ADR-0011: Share buttons sit on the bar, with no menu

- **Status:** Accepted. The owner asked for this on 30 December 2026, after using v0.2.19
- **Date:** 2026-12-30
- **Ships in:** v0.2.20
- **Changes:** ADR-0010 decision 3 (one Share button that opens a menu) and the rule from v0.2.2 that only likes may skip Hibiki's own question
- **Amended by:** [ADR-0012](0012-one-press-is-the-decision.md) (decision 3: one switch, starting off)

## The problem

Reposting worked but took too many steps: open Share, choose Repost, agree in Hibiki, agree in the signer.

## The decision

1. **No Share menu.** Repost, Quote, Copy link and Copy Nostr address are buttons beside Reply, Like and Zap, on every kind of post. News stories have Post about it and Copy link.
2. **Icons everywhere, words where they fit.** Each bar measures its own width. Narrow bars and small cards show icons only. Every button keeps its full name for screen readers and as a tooltip. Reply has a speech bubble.
3. **The owner can stop Hibiki asking before a repost,** as they already can for likes: a tick box in the question, and a switch on Your signal. It starts switched on, is separate from the one for likes, and the signer still decides. New posts, quotes, replies and zaps always ask.

## What it costs

- A bar on a narrow phone holds up to seven buttons, so "who reposted" moves to a second line there.
- With both Hibiki and the signer set not to ask, one tap reposts in public.
