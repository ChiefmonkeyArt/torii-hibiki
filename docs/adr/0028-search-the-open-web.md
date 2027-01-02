# ADR-0028: Search the open web for sources

- **Status:** Accepted. The owner approved it from pictures on 2027-01-02
- **Date:** 2027-01-02
- **Ships in:** v0.2.43
- **Extends:** ADR-0020 (News), ADR-0019 (podcasts), ADR-0006 (size limits), ADR-0012 (privacy)

## The problem

Hibiki's own list is picked by hand, so it stays small. Permaculture, craft, energy and most other subjects have huge communities, and the web has hundreds of thousands of feeds. The owner wants people to reach them, with the smallest footprint possible.

## The decision

Hibiki does not read or store them all. It searches, and reads only what you follow. The search box in News settings takes any subject and answers in this order:

1. **Hibiki's own list**, picked by hand.
2. **Personal blogs**, from Kagi's open Small Web list (MIT licence), whose rules ask for human writers and no generated content. The names, short descriptions and subjects are packed in one file, `service/src/blogs.tsv.gz`. A search reads the file from disk and lets it go, and the words never leave the node.
3. **The wider web**, only when you press the button: Feedly's public feed search for websites and video channels, and Podcast Index for podcasts. The page says what is sent and to whom.

Following one adds it the same way as pasting its address. It is marked "Added by you".

## Limits

- Being found is not a recommendation, and nobody has checked blogs or wider results one by one. The page says so. Hibiki cannot tell reliably whether a person wrote a page.
- Kagi's list is English only and leans towards technology.
- Feedly is a company and could close or limit its search. Everything else keeps working. Its terms ask apps to keep its order, keep featured results, and stay near 20 searches an hour per person. Sites silent for four months are left out unless Feedly features them.
- The blog file ages. `node tools/build-blogs.mjs` makes it again for a release.
- The limit for all page files goes from 112 to 120 KB (ADR-0006). The first load keeps its 32 KB limit.
