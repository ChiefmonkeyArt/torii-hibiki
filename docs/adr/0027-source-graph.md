# ADR-0027: A small graph of sources and people

- Status: proposed, not built
- Date: 2027-01-02

## Why

The owner wants a thorough, growing map of credible human witnesses and sources, with the smallest footprint possible.

## Proposal

- **Two tables in the node's own SQLite file.** `node` holds outlets, people, subjects and stories. `edge` holds how they connect: publishes, writes for, owned by, is about, cites, recommended by. Each link keeps where it came from and the day it was seen. No graph database, no extra service, no AI model.
- **Filled from what the node already reads.** Bylines, labels and links in feeds are turned into links as they arrive. No extra fetching. Article text is never stored.
- **A hand-checked start.** Who runs each listed source already ships in `newslist.ts` and becomes the first links.
- **People grow it.** Someone you follow can recommend a source with a signed Nostr event, so the node knows who vouched for it.
- **Old story links are pruned.** Outlets, people and recommendations stay.

## Showing evidence, not a score

ADR-0020 rules out trust scores and that stays. Software cannot decide what is true. The page shows what is known: a named writer, a known owner, a first-hand account, who else reported it, and who you follow that recommends it. What is not known is left out. First-hand is marked by a person, never guessed.

Two people with the same name stay separate unless a link between them is known. A person is listed only for work they published under that name.

## Measured on 2027-01-02

A trial with 927 real stories repeated to 100,000, and made-up links between them: 120,200 entries and 524,252 links took 48.3 MB on disk. A writer's subjects came back in 0.03 ms and the writers on a subject in 0.05 ms (medians). Reading it added 6.5 MB of memory. This was in the build sandbox, not on a node, and real links will be shaped differently.

## First step

Outlets, people and subjects from feeds already read, shown on the source page as "Who writes here". Recommendations come after that.
