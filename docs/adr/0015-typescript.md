# ADR-0015: The service moves to TypeScript

- **Status:** Accepted. The owner approved it on 30 December 2026
- **Date:** 2026-12-30
- **Ships in:** two small releases. Release A is v0.2.25; Release B is v0.2.28

## Why

Hibiki's service is plain JavaScript. Plebeian is [mostly TypeScript](https://api.github.com/repos/PlebeianApp/Kobo/languages). Using the same language lets code and helpers move between the two, and a type check finds some mistakes before a release does. The v0.2.21 Quote box fault, where two values were passed in the wrong order, is the kind of mistake it can catch, once the page code is covered too.

This does not lower memory. Types are removed when the service is built, so what runs is the same as today.

## What it involves

The service has 21 files and about 2,950 lines. v0.2.24 checked with TypeScript 5.9:

| Setting | Messages |
|---|---|
| Basic | 45 |
| Strict | 841, of which 568 are only a missing type on a function's input |

## The decision

1. **Release A: check, with no change to what runs.** Add a type check to the tests and clear the 45 basic messages. File names stay the same.
2. **Release B: rename and go strict.** The 21 service files become `.ts` with shared types for events, posts and pages. `feed` and `ingest` come last, as they are the largest. Page output must match the release before it exactly.
3. **The builder stays.** esbuild already makes the one installed file (ADR-0013) and reads TypeScript as it is. The type checker is only used in development and is not left on the server: the installer removes it by name, because `npm prune` keeps it.
4. **The browser files wait.** They are sent to the browser as written, with no build step, and page size is limited. They need their own decision.
5. **Node stays.** Plebeian's Kobo code [runs on Bun](https://github.com/PlebeianApp/Kobo). Hibiki uses Node's built-in SQLite through Applesauce and native picture conversion, so Bun is tested separately. It is adopted only if memory is lower and every test passes.
6. **No new features in either release,** so any fault can only come from the move.

## What it costs

- One more development tool to keep up to date.
- Somewhat more code, because types are written down.
- Other Hibiki work waits during Release B, as it touches every service file.

## What Release A found

Release A adds comments only: the built service has the same code, piece by piece, as v0.2.24. Only comments and the brackets around them differ.

The check found one real fault, left as it is because this release changes nothing that runs. `nwcTransport.listen` in `ingest.mjs` waits for an `EOSE` message before it sends a wallet request, but a subscription through the pool never passes that message on. Every wallet request therefore waits for the 2.5 second fallback. Asking each relay directly gave the answer in 0.06 to 0.57 seconds on two public relays. Fixed in v0.2.26, a release of its own.

## What Release B changed

All 21 service files are `.ts` and pass the strict check. Shared shapes are in `service/src/types.ts`. Older decisions still name the files with their `.mjs` endings.

One thing works differently on a server. The picture worker and the store clean-up used to run straight from their source files. An older Node cannot read TypeScript, so both are now built beside the service, and a server runs no code from `src`; it only reads `emoji.json` there. A server still needs only Node 22.13; running the tests or the source needs 22.18.

The built service was compared with v0.2.27 line by line. Apart from comments and the worker's new address, about ten small lines are written differently to satisfy the checker, and each does the same thing. Both builds were then given the same store of 9,004 real public events with the clock held still: all 265 feed outputs, from whole sections to single threads and profiles, were identical byte for byte.

The strict check found no new faults. Reading the wallet code for it did turn up one slow case, left alone here and listed in the to-do file: a request that every wallet relay refuses still waits its full 45 seconds.
