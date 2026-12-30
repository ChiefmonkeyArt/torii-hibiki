# ADR-0013: A small footprint

- **Status:** Accepted. The owner chose changes 1 to 17 of a list of 21 on 30 December 2026: "do 1 - 17 now here"
- **Date:** 2026-12-30
- **Ships in:** v0.2.23
- **Changes:** ADR-0001 (sync every 5 minutes), ADR-0010 decisions on memory (what is held, and how pictures are converted)

## The problem

On Kobo, v0.2.21 used 143 MiB after its first sync and peaked at 164. Most of it was not needed: every event read from the database was also kept in memory, each page was worked out in full for posts nobody would see, and the picture library stayed loaded all day.

## The decision

1. **One copy of each event, in the database.** Applesauce's store still checks and adds every event, but its in-memory copy is emptied after each one. Pages read the database directly and take only the columns they need.
2. **Cards are made only for the posts shown.** All candidates are scored from a few numbers first. Sections of Today share one reading of recent posts.
3. **A finished page is kept** until a sync, the owner's own post, or a newly read name or link could change it. During a sync it is at most 15 seconds old.
4. **Pictures are converted in a process of their own,** which stops 15 seconds after the last one. It gets pictures as temporary files, and is not given Hibiki's secret. Cached pictures are sent straight from disk.
5. **A progressive JPEG over 16 megapixels is not resized.** Decoding one takes up to 3 bytes for every pixel. It is sent at its own size with its metadata removed.
6. **Four relays are read at once,** not all of them, and old posts are deleted 500 at a time.
7. **When nobody has opened Hibiki for 30 minutes it syncs every 30 minutes** instead of every 5, and at once when the owner comes back.
8. **The installer builds the service into one file** with esbuild, pinned in the same lock file and removed afterwards. Nothing generated is kept in the repository.
9. **Node is told to stay small:** `--optimize-for-size`, a 1 MB young space and a 96 MB limit on program memory.

## Measured

A copy of the service with the owner's 840 follows, reading public relays, before and after (total for both processes):

| | v0.2.22 | v0.2.23 |
|---|---|---|
| Opening every page twice, peak | 139 MB | 108 MB |
| 80 new pictures, peak | 194 MB | 159 MB |
| 17 seconds later | 136 MB | 87 MB |
| Opening a page again | 152 to 619 ms | 0 to 2 ms |
| Just started, no pages open (test data) | 84 MB | 72 MB |

With test data, every page has the same content as in v0.2.22.

## Kept as it was

- **Applesauce stays.** It supplies the relay pool, the outbox helpers and the database layer (ADR-0001). Removing it would save about 8 MB.
- **No table of running totals for reactions.** It was built and measured: no less memory, 16 MB more disk and more code, to save about a quarter of a second.

## What it costs

- The first picture after a quiet spell waits a fraction of a second for its process to start.
- One picture on its own briefly needs about 30 MB more than before, because the second process has its own running costs. Over many pictures it needs less, and all of it is given back.
- Pictures pass through temporary files, in a folder only the service can see.
- The first full sync takes a little longer, because relays are read four at a time.
- After a long absence, the first page can be up to 30 minutes old until the sync that starts with it is done.
- A very large progressive JPEG uses more of the reader's data, and one that relies on a rotation tag may appear on its side.
