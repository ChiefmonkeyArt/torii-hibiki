# ADR-0008: Sign in with any Nostr signer

- **Status:** Accepted (2026-12-30, @chiefmonkey)
- **Date:** 2026-12-30
- **Ships in:** v0.2.17 (v0.2.16 was tagged but never installed: its installer missed a file)
- **Amends:** ADR-0001 (sign-in was browser extensions only; remote signers were planned for P2)

## Context

Hibiki only finds a signer built into the browser. Safari on an iPhone has none, so there is no way to sign in from a phone.

Nostr already has a standard for this, [NIP-46](https://github.com/nostr-protocol/nips/blob/master/46.md). The app makes a `nostrconnect://` link that names the relays to use, and any signer that supports the standard can answer it. A signer can also give the app a `bunker://` link, and then the signer names the relays. Neither way needs one particular relay or one particular signer.

An earlier idea was to connect the browser to one signer's own relay. That was wrong, and it is rejected: it would tie Hibiki to one app and show the reader's device address to a single server.

Hibiki also has a rule from ADR-0001 that the browser never connects to relays, so relays never see the reader's address. Sign-in must keep that rule.

## Decision

1. **Standard sign-in, any signer.** The sign-in page offers:
   - **Open signer app**: a `nostrconnect://` link. The phone opens whichever signer handles it.
   - **Copy link** and **Show QR code**, for a signer that doesn't open by itself or is on another device.
   - **Paste a bunker link**, for signers that start the connection.
   - **Browser extension**, unchanged, when there is one.

   No signer is named or preferred.
2. **Several independent relays.** The link lists relay.ditto.pub, offchain.pub and relay.nostr.net (changed in v0.2.18: nos.lol and nostr.mom do not answer Kobo). Any one of them is enough. No Primal, and no signer's own relay. The server's owner can change the list (`HIBIKI_SIGNER_RELAYS`, separated by commas). A bunker link uses the relays inside it, public `wss://` addresses only.
3. **The browser still only talks to Hibiki.** It passes sealed messages to Hibiki's server, and the server exchanges them with the relays. Relays see the server's address, not the device's. The page's security policy stays `connect-src 'self'`. Wallet payments already work this way.
4. **It works while Safari is asleep.** iPhones pause Safari when the signer app opens, so a direct relay connection would miss the reply. The server keeps listening and holds the sealed reply for up to five minutes, in memory only.
5. **The server can't read or sign anything.** The browser makes a connection key and keeps it on that device. Messages are encrypted between the browser and the signer (NIP-44). The browser checks the link's one-time secret before trusting a signer.
6. **Same owner check.** The signer still signs the same login request, and only the owner's key gets in.
7. **One pairing per device.** The connection is kept until sign-out, which deletes the key and tells the signer to end the session. The link asks once for the actions Hibiki uses, so a signer that remembers approvals doesn't ask each time.
8. **Limits on the open part.** Pairing has to work before sign-in, so that part accepts signer messages only (kind 24133), with limits on size, waiting time (five minutes in all before sign-in), number at once (4 per visitor, 12 in all, the owner's kept apart) and tries per visitor. Relay names that resolve to private addresses are refused.

## What this does not hide

The signer app connects to the relays itself. Those relays see the phone's address from the signer app, as with every Nostr app that uses the standard. Hibiki can't change that, but it adds nothing to it, and no single relay is required.

## Consequences

- Phones can sign in, like, post and zap with any NIP-46 signer.
- The encryption code Hibiki already ships for wallets is reused, and loaded only when a remote signer is used. No new packages.
- If all the listed relays are down, a new sign-in fails. An existing session keeps working for reading.

## Tests before release

- A stand-in signer pairs by link and by bunker, signs in, likes and signs out.
- Wrong secret, wrong key, one relay down, all relays down, and a reply that arrives while the page is paused.
- The browser opens no connection except to Hibiki.
- Size budgets hold. The extension route still works.
- After install: the owner signs in from an iPhone.
