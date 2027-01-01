# ADR-0022: Private groups with Cordn

- **Status:** Accepted. The owner approved the text version, both backups, and putting it live with its coordinator, on 2027-01-01
- **Date:** 2027-01-01
- **Ships in:** v0.2.35
- **Backups changed by:** ADR-0023
- **Extends:** ADR-0021 (groups), ADR-0006 (page size), ADR-0008 (sealed messages through the node), ADR-0012 (one press)

## The problem

Public groups can be read by anyone. The owner wants groups only the people in them can read, and chose [Cordn](https://github.com/Cordn-msg/cordn).

## The decision

1. **Cordn's protocol, text first.** Groups are locked with MLS. A coordinator stores locked messages and hands them on. It never has a key.
2. **The chat keys live in the browser, in the shell.** `web/cordn.js` is loaded on first use. The page in the frame asks for things by name and never sees a key.
3. **The node carries sealed envelopes only.** `service/src/cordn.ts` passes kind 21059 between the owner's browser and one coordinator, the one in `HIBIKI_CORDN`. With that setting empty, nothing about private groups shows.
4. **Few signer presses.** Turning on takes two signatures and one unlock, once in each browser. Making a group, inviting and chatting need none. Checking for invites takes one signature and one unlock, and happens by itself at most once an hour. A backup takes one.
5. **Limits:** 50 people in a group, text, replies and likes, and in groups made in Hibiki only the maker is admin.
6. **Two backups.** Each reader saves an encrypted copy of their chats, which only their own signer opens. The coordinator's database is copied every night, and the owner keeps a copy of the coordinator's own key in their password manager.
7. **The installer runs the coordinator.** cordn-rs v0.6.3 is downloaded from its release page and checked against a fixed hash. It runs as its own user with a 64 MB limit and opens no port. Only root can read its key. If it does not start, Hibiki carries on without it, so one signed release is enough to put both live. It uses relay.contextvm.org and nos.lol: relay2.contextvm.org, in the first plan, did not answer on the day.
8. **Who sees what** is a dialog, not a third column, so the chat keeps its width.

## Who sees what

| | Sees | Does not see |
|---|---|---|
| People in the group | Names, npubs, everything sent after they join | What was said before |
| The node | Which npubs get an invite, whose names it looks up, size and time of messages | The words |
| Relays and everyone else | That an npub has turned on private groups | Which groups, who is in them, what is said |

## Risks we accept

- The MLS library, [ts-mls](https://github.com/LukaJCB/ts-mls), is a release candidate and has had no formal audit. The page says so.
- Clearing the browser without a backup loses the chats.
- A backup made before your own last change of membership cannot reopen that group. An admin has to remove and invite you again. Hibiki asks for a new backup after each change.
- If the coordinator is lost, groups stop until it is restored with the same key. A nightly copy kept on the same server does not help if that server is lost.
- Leaving deletes the chat here. The name stays on the list until an admin removes it.
- The signer must be connected again once, to allow two more kinds (450 and 25910).

## How it was checked

- Three service tests run the exact file the browser gets, against a stand-in coordinator and against the real one (`CORDN_SERVER=/path/to/cordn-server`).
- Cordn's own client, at its current source, and Hibiki invited, wrote to, read and removed each other in both directions, with Cordn's transport sealing off and on. The real coordinator used 16 MB in that short run.
- Chromium at 1440 and 390, light and dark, with made-up people: turn on, make, invite, chat, like, remove, back up, clear the browser, restore.
- The same Cordn and Hibiki run again over the two public relays. The workspace rewrites secure connections, so the coordinator reached them through a small local bridge.
- The installer on a throwaway server with systemd and Caddy: first install, update, a coordinator that will not start, a wrong download, and off.
- Not checked: the cordn.net web app, a real signer app, and weeks of use.

## Sizes

The crypto is about 110 KB, loaded on first use, limit 112 KB. The shell limit goes from 8 to 8.5 KB and all page files from 90 to 96 KB (ADR-0006). The first load is unchanged.
