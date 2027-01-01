# ADR-0023: Automatic backups for private groups

- **Status:** Accepted. The owner approved automatic encrypted backups and a copy away from the server on 2027-01-01
- **Date:** 2027-01-01
- **Ships in:** v0.2.36
- **Extends:** ADR-0022 (private groups)

## The problem

Private chats live in one browser, and the coordinator's database on one server. ADR-0022 asked the reader to save a file after every change, and its nightly copy was on the same server. Both are easy to lose.

## The decision

1. **The chats: each browser keeps a locked copy on the owner's node.** The browser makes a random key and the owner's signer locks it, once: one more approval when private groups are turned on. Each backup after that needs no approval.
2. **When.** A moment after someone joins, leaves or is added, and at most hourly when there are only new messages. The coordinator still holds the messages since the last copy, so they come back too. It works while Hibiki is open.
3. **The node cannot read them.** `service/src/keep.ts` keeps one slot for each browser, four at most, in `private/` in its data folder. A backup replaces the last one whole or not at all.
4. **One browser at a time.** Two live copies of the same chat keys would break the group. A browser that brings a backup back takes over its slot. The old browser is told, and stops.
5. **The coordinator: nightly, here and away.** `service/src/groupcopy.ts` copies the database, seven kept, then sends a locked copy to four independent Blossom servers, three kept: blossom.ditto.pub, nostr.download, blossom.data.haus and blossom.dreamith.to. Each night it checks that the last one is still there and sends it again if fewer than two servers have it.
6. **One thing to keep safe.** The lock is made from the coordinator's own key in `/etc/hibiki/cordn.env`. A locked note on public relays says where the copies are. So that one file, in a password manager, is enough to rebuild.
7. **Rebuilding.** Put `cordn.env` in `/etc/hibiki` on the new server and run the installer. With a key and no database it fetches the newest copy before the coordinator starts. If it cannot tell whether a copy exists, the coordinator stays off rather than starting empty.
8. **A failed copy never stops anything.** The copy here is still made, and the dialog "Who sees what, and backups" shows the date of each.

## Who sees what

The storage servers see a locked file, its size, when it came and the server's address. The relays see a locked note from the coordinator's public key. Neither can tell who is in a group or what is said.

## Risks we accept

- Free storage servers can delete files when they like. Four of them, and a check each night, make that unlikely to matter.
- Up to a day of messages can be lost with the server. Browsers still have the ones they had already read. A change of membership in that day can leave a group out of step, and it then has to be made again.
- The chat backups are on the node, so losing the node and the browser together loses the chats. "Save a backup file" is still there.
- Anyone with `cordn.env` can open the coordinator's copies. They hold locked messages and delivery details, never the words.

## How it was checked

- Service tests: no signer press after the first backup, a new browser taking over, the old one stopping and taking the chats back, half an upload, a server that lost its copy, a damaged copy, no relays, and a new server with the saved key. The chat ones were also run against the real coordinator.
- A throwaway key with the four real servers and the real relays: sent, left alone when nothing changed, fetched into an empty folder, deleted.
- Chromium, light and dark: turn on, chat, bring back in a second browser, the old one told, and someone who turned on before this version.
- The installer on a throwaway server: see the progress log.
- Not checked: a real signer app, and how long each server keeps files.
