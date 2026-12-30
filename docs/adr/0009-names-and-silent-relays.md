# ADR-0009: Find every name, and plan around silent relays

- **Status:** Accepted. The owner asked for these fixes on 30 December 2026
- **Date:** 2026-12-30
- **Ships in:** v0.2.18
- **Builds on:** ADR-0001 (the server reads relays, the browser never does), ADR-0007 (Kobo)

## The problem

People the owner follows appeared as a code with no name or profile. Two causes:

1. Some large relays (nos.lol, nostr.mom, relay.damus.io) do not answer Kobo's server. Hibiki kept planning to read people's posts there.
2. Hibiki asked one profile relay for everybody at once, and relays cap how much they return. It came back with 270 of 840 profiles.

## The decision

1. **Check relays hourly.** A relay that does not answer one small request within six seconds is left out for that hour, and the people it covered are read from another relay they use.
2. **Look up every missing name.** Hibiki asks several independent relays for the profile of anyone it shows: follows, repliers and people mentioned. Each person is looked up at most once an hour. profiles.nostr1.com joins the list (`HIBIKI_PROFILE_RELAYS`). No Primal.
3. **Ask in small parts.** One kind at a time, 150 people at a time.
4. **Read in full once, then only changes.** Follow lists, profiles and reactions already held are not fetched again on every sync.
5. **One bad event is skipped,** not allowed to end a sync.

## What it costs

- Profile relays learn which profiles this server looks up. They see the server's address, never the reader's.
- A relay that comes back is used again at the next hourly check.
- The first sync after a start takes about 90 seconds. Later ones take 25 to 40.
