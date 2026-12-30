# ADR-0007: Hibiki runs on Kobo, behind Caddy, without Torii Base

- **Status:** Accepted (2026-12-29, @chiefmonkey)
- **Date:** 2026-12-29
- **Ships in:** v0.2.15
- **Retires:** ADR-0002 (agent deploys, which only covered the old chiefmonkey.art server)

## Context

Hibiki was removed when chiefmonkey.art was wiped on 9 December. Development now happens on Kobo first. Version 0.2.14 can't be installed there:

- `install.sh` stops if Torii Base is missing, and it sets up nginx. Kobo uses Caddy.
- The service expects a private relay at `ws://127.0.0.1:7777`. Kobo has a shared test relay instead. Hibiki sends your posts to that first relay as well as your own, so pointing it at Kobo's would put your real posts in the marketplace's test data.
- The deploy key from ADR-0002 was set up on the old server, which no longer exists.

## Decision

1. **Own address.** Hibiki lives at `https://hibiki.kobo.plebeian.app/hibiki/`. The bare address redirects there. Keeping the `/hibiki/` path means the app itself doesn't change.
2. **Caddy replaces nginx in the installer.** It writes one file, `/etc/caddy/sites/hibiki.caddy`, with the same security headers as today. It checks the whole Caddy setup before reloading, and restores the previous state if the check or the health test fails. It never edits `kobo.caddy` or any other site.
3. **Torii Base, Suite and Continuum are no longer needed.** The address and your npub are given on the install command and remembered for later updates. The old nginx and Torii code is deleted. With the extra checks and the Node step the installer ends up about 1 KB larger; the repository is smaller, because the deploy scripts go. v0.2.14 remains for anyone still on Torii Base.
4. **No local relay needed.** The first relay becomes optional and is empty on Kobo. Hibiki then uses the relays in your own Nostr relay list, plus the three it already uses for finding people (purplepag.es, relay.damus.io, nos.lol). Kobo's relay gets nothing from Hibiki.
5. **Kept apart from the shop.** Same as before: its own locked-down system user, its own folders (`/apps/hibiki`, `/etc/hibiki`, `/var/lib/hibiki`), port 8795 on the server only, and a 320 MB memory limit. The installer stops early with less than 2 GB of free disk and, when Hibiki isn't already running, if the port is taken or less than 500 MB of memory is free.
6. **Its own Node if needed.** Hibiki needs Node 22.13 or newer. If the server's Node is older, the installer puts a pinned, checksum-checked copy under `/apps/hibiki/`. The server's Node is never changed. (Detail added while building.)
7. **Fresh start, no backups.** The feed refills from relays. A new sign-in secret is made.
8. **You run the first install.** The old deploy workflow, its scripts and its public key are removed, because they point at a server that's gone. If you want releases installed for you later, that gets its own decision.
9. **Code goes to git.plebeian.app first, GitHub second.** The install command uses git.plebeian.app.

## Consequences

- Only you can sign in, as before. The page is public, but your feed isn't.
- Kobo is a test server, but Hibiki on it is real: likes, replies and zaps go to public Nostr from your own identity.
- If Hibiki stops, the shop carries on.
- The same installer should suit other servers that use Caddy this way. Plebeian nodes, including chiefmonkey.art, manage their own web server file, so Hibiki there needs to become an optional Plebeian app. That is a later decision.
- Not known yet: Kobo's free memory and disk. The installer checks both before changing anything.

## Checks before release

- Install, update, failed update and rollback on a throwaway server with Caddy.
- The headers Caddy sends match `tools/headers.mjs`.
- With no first relay set, reading, posting and zap receipts still work, and nothing contacts Kobo's relay.
- The existing test suite and size limits still pass.

## Alternatives considered

- **`kobo.plebeian.app/hibiki/`.** It would mean editing the shop's web server file and sharing its address, so a fault in one could reach the other.
- **Keep both nginx and Caddy in the installer.** More code for a setup you no longer run.
- **Use Kobo's relay as the first relay.** Mixes personal posts into marketplace test data.
- **Wait for the Plebeian app installer.** Kobo doesn't use that installer, so waiting gains nothing here.
