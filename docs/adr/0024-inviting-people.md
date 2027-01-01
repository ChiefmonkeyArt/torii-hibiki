# ADR-0024: Inviting people who are not here yet

- **Status:** Accepted. Asked for by the owner on 2027-01-01 after making the first real group
- **Date:** 2027-01-01
- **Ships in:** v0.2.38
- **Extends:** ADR-0022 (private groups)

## The problem

A private group can only add someone who has already published a one-use card to this coordinator. Hibiki therefore refused everyone else, so the owner could not choose his own team. Nothing told them about the group either.

## The decision

1. **Anyone can be chosen.** People who are ready are added at once. The rest go on the group's waiting list, kept in the admin's browser and in its backups.
2. **The list empties itself.** While the admin's Groups page is open, Hibiki looks at most once a minute and adds anyone who has become ready. The admin chose them already, so there is no second question and no signer approval.
3. **One link per group, to share anywhere.** It is Cordn's own group reference (`spec/applications/group-ref.md`) on cordn.net, holding the group's delivery number, the coordinator's public key and its relays. cordn.net signs the person in, sets them up with our coordinator and asks to join.
4. **The link opens nothing by itself.** An admin sees who asks and chooses Let in or Decline. The group's name is left out of the link.
5. **No direct message is sent.** It would need a signer approval for each person, and would publish who was written to and when. The admin shares the link where they already talk.

## Who sees what

Anyone with the link can see which coordinator a group uses and its delivery number, and can ask to join. They cannot see its name, its people or its messages. The coordinator sees who asked.

## Risks we accept

- cordn.net is somebody else's website. Whoever follows the link signs in there, and their chats live in that browser. A Hibiki of their own uses its own coordinator and cannot follow the link yet.
- Adding people waits for an admin with the Groups page open.
- A link cannot be withdrawn. Requests can be declined.

## How it was checked

- Service tests, with the stand-in and the real coordinator (cordn-rs v0.6.3): chosen too early, let in once ready, two people asking, one let in and one declined, no signer press.
- Cordn's own code reads the link and makes the same one from the same details. cordn.net's source was read for what it does with it.
- Chromium, light and dark.
- Not checked: a real person following a link on cordn.net.
