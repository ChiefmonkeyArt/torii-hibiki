# ADR-0021: Groups, starting with public ones

- **Status:** Accepted. The owner approved the layout and the build on 2027-01-01
- **Date:** 2027-01-01
- **Ships in:** v0.2.34
- **Extends:** ADR-0006 (page size), ADR-0012 (one press)

## The problem

Hibiki had no groups. The owner wants public groups people can browse and join now, private groups later, and the photos, video and sound a group shares.

## The decision

1. **Public groups come first, using NIP-29.** Each group lives on one group server, which keeps its members and messages.
2. **Groups sits after Circle in the top bar.** Discover lists public groups from several servers, with search, four orders and "N you follow". A group can be read before joining.
3. **Your groups** are those you joined, those whose server already lists your public key as a member, and those on your public group list (kind 10009). Hibiki reads that list and never changes it.
4. **Each group has Chat and Media.** Media gathers its photos, video and sound, newest first.
5. **Servers can be added and invites pasted** (`naddr1…` or `server'group`).
6. **Empty and test groups are set aside** behind one button. Groups marked hidden are not listed.
7. **The built-in servers were opened one by one on 2027-01-01.** `relay.highlighter.com` is not among them because many of its groups are adult. Anyone can add it.

## Keys and privacy

- The node holds no key. Every message, like, join, leave and server sign-in is drafted by the page, signed in the shell by the owner's signer, and passed on by the node. Only kinds 7, 9, 9002, 9007, 9021, 9022 and the sign-in 22242 are allowed.
- Reading a public group needs no sign-in. A server that wants one asks for its own signature. It lasts while the connection is kept, and there is no sign-in shared between servers.
- Membership lists are public on most servers. Joining tells the server who you are, and the page says so.
- The node connects to the servers, so they see its address and not the reader's. Pictures go through the image proxy.
- Messages are kept in memory only. `/var/lib/hibiki/groups.json` holds added servers, groups joined and left, and when each was last read. **It is not a cache.**

## Limits

- A server can refuse a post, a join or a new group. Hibiki shows its words.
- Files cannot be uploaded yet; a pasted link to a picture or video shows in the chat.
- NIP-29 is not private. Group servers can read everything.

## Next, each with its own decision

1. Cordn for private groups, which needs a coordinator on the node.
2. Marmot, used by White Noise. It was rewritten, still uses MLS, and its TypeScript library calls itself alpha and unaudited.
3. Iris Chat, which uses a double ratchet. It is an open proposal (NIP-117 and 118), not an accepted NIP, and its library warns of breaking changes.

No buttons are shown for these until they work.

## Sizes

The page is two parts, each under 8 KB. The limit for all page files goes from 80 to 90 KB (ADR-0006). The first load is unchanged.
