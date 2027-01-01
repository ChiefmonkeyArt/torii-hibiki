# ADR-0026: White Noise groups

- **Status:** Accepted. Mockups approved by the owner on 2027-01-01
- **Date:** 2027-01-01
- **Ships in:** v0.2.40
- **Extends:** ADR-0021 (groups), ADR-0022 (private groups with Cordn), ADR-0006 (size limits), ADR-0012 (privacy), ADR-0025 (telling people apart)

## The problem

Hibiki has public groups and private Cordn groups. Many people chat privately in [White Noise](https://www.whitenoise.chat), a free, open source app built on the Marmot protocol. The owner wants the good group systems in one place, so people can decide for themselves which they like.

## The decision

1. **White Noise groups sit in the same Groups page,** each marked "Private · White Noise". Cordn groups are marked "Private · Cordn".
2. **Hibiki joins White Noise groups. It does not make them.** In our tests White Noise never showed our messages in a group made with the toolkit we use. Groups made in White Noise work both ways. New group says how to start one in the app.
3. **The locks are worked in the browser,** by [marmot-ts](https://github.com/marmot-protocol/marmot-ts) 0.10.0, pinned exactly. The node carries locked messages to and from the relays and cannot read them. It accepts only the kinds of event these groups use.
4. **It costs nothing until used.** The engine is about 311 KB compressed and loads only after White Noise is connected.
5. **An invite shows who sent it and who is in the group** before you join, with the ties and trust number of ADR-0025.
6. **Backups follow ADR-0022:** a copy locked to your own key. It is restored only into a browser that holds no White Noise groups, and the restored copy takes new keys before it writes.

## Who sees what

- **People in the group:** your name, picture and messages.
- **The relays:** that a locked message passed, and when. They cannot read it.
- **Your node:** the same as the relays, and that you use White Noise.
- **Anyone:** that your key can be invited, because the chat key is public.

## What the signer is asked

| Step | Signatures | Unlocks or locks |
|---|---|---|
| Connect | 2, or 3 with no private inbox list yet | none |
| Each new invite letter | none | 2 |
| Join | 2 (one is a new chat key for the next invite) | none |
| Chat, like, reply | none | none |
| Backup | none | 1 |

An inbox list that already exists is never changed. New signer connections ask for the kinds 450, 10050 and 30443 up front; a signer connected earlier may ask the first time.

## Size limits

"Napplet in all" rises from 104 to 112 KB for the new screens, which load on use. The trusted page rises from 8.5 to 9 KB, as it starts the engine and passes requests to it. The first load and the 8 KB limit for each part do not change. The engine has its own limit of 320 KB.

## Risks we accept

- marmot-ts is alpha, and its authors say not to use it in production yet. Nobody has audited it. The version is pinned and every update is tested against the real engine first.
- Whoever holds your browser's data can read the chats in it, as with Cordn.
- An invite may be addressed to another app that uses your key. Hibiki then says so and leaves it alone.

## Limits

- Photos and files are not shown. The chat offers "Open it in White Noise".
- People are added and removed in White Noise.
- One browser tab at a time holds the chats.
- Invites are checked at most once an hour, or with Check now.
- To tell invites from ordinary private messages without asking the signer, letters under 4,500 characters are skipped. The smallest invite measured was 4,868, and the longest ordinary message 4,188.

## Later

Photos in the chat, and making groups from Hibiki once that works in White Noise.

## How it was checked

- With the real White Noise engine ([mdk](https://github.com/marmot-protocol/mdk), wn-agent 0.23.0): join, messages both ways, replies, likes, and carrying on after a restored copy.
- In Chromium, dark and light, with a stand-in signer: connect, invite, join, chat, reload, a second tab, backup, restore in a new browser, and leave.
- The White Noise phone app itself has not been tried.
