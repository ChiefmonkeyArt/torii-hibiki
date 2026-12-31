# ADR-0019: Podcasts live in Listen and Watch

- **Status:** Accepted (the owner, 31 December 2026: "these layouts are great"). Comments and everything that sends sats are decided here but not built yet
- **Date:** 2026-12-31
- **Ships in:** v0.2.31 (following, player, queue, favourites, chapters, transcripts, video); comments and sats later

## The problem

Listen is a list of audio posts from the circle and Watch is a grid of videos. Neither can follow a podcast. The owner wants to listen to and watch podcasts on a laptop, with less to work out than in Fountain.

## The decision

1. **Podcasts go inside Hibiki,** in the existing Listen and Watch tabs. No separate app and no new sign-in.
2. **RSS is the source.** Any public show can be followed by searching the [Podcast Index](https://podcastindex-org.github.io/docs-api/), pasting an RSS address or importing an OPML file.
3. **The open podcast tags are used where a show has them:** [the Podcasting 2.0 namespace](https://raw.githubusercontent.com/Podcastindex-org/podcast-namespace/main/README.md) for chapters, transcripts, video and payment splits. A show without them still plays.
4. **Listen is three columns,** like Circle: places and shows, episodes, the chosen episode. Today's circle audio moves to "From your circle". Nothing is removed.
5. **Watch is the video first,** with comments, chapters and other videos beside it. Circle videos and live streams keep their own filters.
6. **One player bar.** It stays while you move around Hibiki. Audio and Video switch the same episode and aim to keep your place.
7. **The node fetches feeds,** only downloads one again when it has changed, and keeps a compact copy. Episodes stream and are not stored.
8. **Followed shows, place and queue stay on the node.** Publishing followed shows as a [public Nostr list](https://nips.nostr.com/51) is off until the owner turns it on.
9. **Comments are Nostr comments tied to the episode's own ID** ([NIP-73](https://raw.githubusercontent.com/nostr-protocol/nips/master/73.md)), so other apps using the same ID can show them.
10. **One press zaps the show** through the connected wallet, split the way the show's feed asks. The first version pays Lightning addresses only. If any share cannot be paid that way, Hibiki says so before the first payment. A show with no Lightning address has no zap or streaming controls.

## Queue, favourites, following and sats

The owner asked for these on 31 December 2026.

1. **Play next** puts an episode at the top of the queue. **Add to queue** puts it at the end. Both are on the episode page and in the menu on every row. An episode is in the queue once: adding it again moves it. The queue can be dragged into order, and what is playing is never interrupted.
2. **Follow and Unfollow** are one button. Following brings a show's new episodes into New episodes. Unfollowing stops that, turns streaming off for the show, and keeps your favourites and your place. "Subscribe" is not used, because it can sound like paying.
3. **Favourites** are a heart on an episode or a show. They have their own place on the left and do not depend on following. They replace "Saved" in the first drawings. They stay on the node.
4. **Stream sats** is chosen per show and is off until you turn it on.
   - You pick sats a minute. It counts minutes of real time while playing, whatever the speed, and stops on pause.
   - It is paid every 10 minutes, because small shares cannot be paid each minute: 2% of 10 sats is less than one sat, and the wallet tested takes 1 sat or more. Anything left waits for the next payment to that show.
   - It counts towards the existing daily limit (10,000 sats unless changed). At the limit it stops and says so. A failed payment never stops the episode.
   - The player always shows when streaming is on.
5. **Zap with comment** is one press. The comment appears in the episode's chat with the amount beside it.
   - Order: the signer signs the comment, the wallet pays, then the comment is posted. If signing is declined, nothing is spent. If nothing could be paid, nothing is posted and the words come back.
   - If only some shares are paid, the comment shows the amount really paid.
   - It needs one signature. The payment is an ordinary Lightning-address payment, not a Nostr zap, because one of the two addresses tested does not accept Nostr zaps.
   - "None" sends the comment without sats. Without a connected wallet, only that choice is offered, because Hibiki cannot see whether an outside wallet has paid.
   - The amount on another person's comment is what their app says. Hibiki cannot prove it, so amounts never change the order of the chat.
   - Payments carry the [podcast payment note](https://podcasting2.org/docs/podcast-namespace/examples/value/metadata) where the wallet accepts comments, so the show can tell which episode it was for.

## Video goes through the node

The owner decided on 31 December 2026: "route video through the node at 720p by default".

- The show's host sees the node's address, never the listener's.
- 720p is the default where a show offers it. Otherwise Hibiki picks the nearest size below it, or the only size there is.
- The cost is traffic. One 81-minute episode measured about 160 MB as audio, 0.6 GB at 360p, 1.8 GB at 720p and 3.2 GB at 1080p. Each comes into the node and goes out again.
- Loading video straight from the host was turned down, because it shows the host the listener's address.

## How video streams play

The browser's own player is used, with no add-on. Chrome played a streamed episode at 720p inside Hibiki's sealed frame, through the node, on 31 December 2026. The node rewrites the video's list of pieces so each one comes from the node. A browser that cannot play such streams gets the audio only.

## Order of work

1. v0.2.31: follow and unfollow, import, episode list, player, place, queue, Play next, favourites, chapters, transcripts and video
2. Comments, then zaps with splits, zap with comment and streaming sats

"New episodes" shows the last 14 days of unplayed episodes. A show you only looked at is dropped after a week.

## Size

All page files together may now be 72 KB instead of the 50 KB of ADR-0006 (62 KB used). First load stays within 32 KB and each part within 8 KB. The player part loads three seconds after start and carries its own styles.

## Still to prove

- Streamed video in browsers other than Chrome. [Support varies](https://caniuse.com/http-live-streaming).
- A real split payment, and streaming over a whole episode. No sats have been sent yet.
- Signer apps must be told about episode comments (kind 1111) when they pair, so they do not ask each time.
- Whether Fountain shows these comments, and their sats, in its own chat.
- How many shows use Lightning addresses. LINUX Unplugged uses the older node payments (keysend), so it could not be paid at first.
- Audio and video of one episode may differ in length, so keeping the place could be a few seconds out.
- Memory on Kobo with many large feeds. Feeds of 1.2 to 2.6 MB were seen, and the service limit is 320 MB.
