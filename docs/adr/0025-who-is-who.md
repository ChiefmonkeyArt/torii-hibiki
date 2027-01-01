# ADR-0025: Telling people apart when you invite them

- **Status:** Accepted. Asked for by the owner on 2027-01-01
- **Date:** 2027-01-01
- **Ships in:** v0.2.39
- **Extends:** ADR-0024 (inviting people)

## The problem

Copied profiles are common, and the list for choosing people showed a name, and often no picture. Nothing helped the owner see who was real.

## The decision

1. **Each person says how you are tied:** You follow each other, You follow, Follows you, or You don't follow.
2. **Each person has a trust number out of 100.** It comes from how many of the people you follow also follow them, and that count is written beside it. The first few followers matter most (a logarithmic scale), and the best known person you follow is 100.
3. **It is worked out on your node** from follow lists it already keeps. No outside scoring service is asked. Until the first count after a start is done, the list says so and shows no number.
4. **A name that somebody better known already uses is marked** "Same name as another".
5. **The best known come first.** Search still covers only people you follow. A stranger appears only when their npub is pasted, with the same facts.
6. **Pictures:** older profiles that use `http` or `image` now show theirs, a picture that fails is tried once more, and someone without one gets their first letter.

## Risks we accept

- Trust means known in your circle, not honest. Somebody real and new has a low number.
- The number is yours alone. Another person's Hibiki gives another number.
- A profile with no picture, or one on a server that has gone, still has none. Only its owner can fix that.

## Later

NIP-85 lets people choose a service that publishes signed scores, such as Brainstorm. The owner has not chosen one. It could be shown beside this number.

## How it was checked

- Service tests for each tie, the number, alike names, pasted keys and the time before the first count.
- Chromium, light and dark, with the owner's public follow list.
