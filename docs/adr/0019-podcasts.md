# ADR-0019: Podcasts live in Listen and Watch

- **Status:** Accepted (the owner, 31 December 2026: "these layouts are great"). Discover added the same day at the owner's request
- **Date:** 2026-12-31
- **Ships in:** v0.2.31 (following, player, queue, favourites, chapters, transcripts, video); v0.2.37 (Discover, comments, zaps and streaming sats); v0.2.42 (Home and livelier checks)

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
10. **One press zaps the show** through the connected wallet, split the way the show's feed asks. The first version pays Lightning addresses only. Shares that cannot be paid that way are named beside the comment box, and their part goes to the shares that can. A show where less than half can be paid has no zap or streaming controls.

## Discover and Your List

Added 31 December 2026. The owner opened Listen, found it empty, and found the search far from its results.

1. **Discover is the first place in Listen,** and what opens when no show is followed.
2. **The middle column has everything:** one search box, then covers grouped by topic. Search results appear under the box, in place of the topics.
3. **One press on a cover follows the show.** Another press removes it. There is no save button: each press is saved on the node, and the episodes arrive in the background.
4. **Your List is the right column,** grouped by the same topics. The old page for adding shows is gone.
5. **The offered shows are a file in the code** (`service/src/shows.json`), so Discover works at once and tells no one what you look at. Bitcoin, Nostr and creative shows come first, then the most popular shows worldwide. Mainstream news is offered last. `tools/build-shows.mjs` checks every feed and makes the file again; it is run by hand.
6. Labels say which shows have video and which take sats. A show takes sats when at least half of its shares have a Lightning address.

## Queue, favourites, following and sats

The owner asked for these on 31 December 2026.

1. **Play next** puts an episode at the top of the queue. **Add to queue** puts it at the end. Both are on the episode page and in the menu on every row. An episode is in the queue once: adding it again moves it. The queue can be dragged into order, and what is playing is never interrupted.
2. **Follow and Unfollow** are one button. Following brings a show's new episodes into New episodes. Unfollowing stops that, turns streaming off for the show, and keeps your favourites and your place. "Subscribe" is not used, because it can sound like paying.
3. **Favourites** are a heart on an episode or a show. They have their own place on the left and do not depend on following. They replace "Saved" in the first drawings. They stay on the node.
4. **Stream sats** is chosen per show and is off until you turn it on.
   - You pick sats a minute. It counts minutes of real time while playing, whatever the speed, and stops on pause.
   - It is paid every 10 minutes, because small shares cannot be paid each minute: 2% of 10 sats is less than one sat, and the wallet tested takes 1 sat or more. A share under one sat gets none. Ten minutes that could not be paid is dropped and never added to the next payment.
   - It counts towards the existing daily limit (10,000 sats unless changed). At the limit it pauses until tomorrow and says so. Ten minutes may not be more than the limit for one zap. A failed payment never stops the episode.
   - The player always shows when streaming is on.
5. **Zap with comment** is one press. The comment appears in the episode's chat with the amount beside it.
   - Order: the signer signs the comment, the wallet pays, then the comment is posted. If signing is declined, nothing is spent. If nothing could be paid, nothing is posted and the words come back.
   - If only some shares are paid, the comment shows the amount really paid.
   - It needs one signature. The payment is an ordinary Lightning-address payment, not a Nostr zap, because one of the two addresses tested does not accept Nostr zaps.
   - "None" sends the comment without sats. Without a connected wallet, only that choice is offered, because Hibiki cannot see whether an outside wallet has paid.
   - The amount on another person's comment is what their app says. Hibiki cannot prove it, so amounts never change the order of the chat.
   - Payments carry the words and the episode's name where the receiving wallet accepts a note. The [podcast payment note](https://podcasting2.org/docs/podcast-namespace/examples/value/metadata) is not used: it needs a public address for each payment.

## Home, and keeping it lively (v0.2.42, approved by the owner on 2027-01-02)

The owner found Listen the same from one day to the next. Feeds were read about once an hour, and the page asked for its list once and never again.

1. **Listen opens on Home** when a show is followed: Just out (one new episode per show), Carry on, what your circle is talking about, and five shows not followed, one from each of five topics, changed each day. Happening now and Up next sit at the side.
2. **Feeds are read every 15 minutes.** On 2 January 2027, 84 of the 92 offered shows answered "not changed", so nothing was downloaded again. A feed sent again unchanged is not stored again, and one over 1 MB whose server never says "not changed" stays hourly.
3. **The page never moves while you read.** New episodes wait behind a button. Counts change in place.
4. **Live counts are for what is on screen.** An open Home asks the node every 30 seconds and stops when the tab is hidden. The node asks the relays for new posts every 3 minutes and for their likes, replies, reposts and zaps every 25 seconds at most, and only while someone asks.
5. **"Talking about" comes from posts.** As far as we know, no app shares what people are playing. Posts and comments that name an episode by its public ID are used, from people you follow, this week. Boosted amounts are what the app says and are not proven.
6. **Episodes of shows you do not follow** get their name and picture from the Fountain or OnlyBoosts page the post links to, read by the node and kept. A press opens that page.
7. **Video only on YouTube:** a show in `shows.json` can name its channel (`yt`). The node reads the channel's public list, leaves out Shorts, and Watch shows the videos as links that open on YouTube. The pictures come through the node. Nothing from Google loads in Hibiki. American Alchemy with Jesse Michels is the first.

Today and Circle are to get the same treatment next.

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
- Signer apps paired before v0.2.37 may ask once about episode comments (kind 1111).
- The limit for all page files goes from 96 to 104 KB (ADR-0006). Discover and the comments load on first use; the first load stays within its 32 KB limit.
- Whether Fountain shows these comments, and their sats, in its own chat.
- How many shows use Lightning addresses. LINUX Unplugged uses the older node payments (keysend), so it could not be paid at first.
- Audio and video of one episode may differ in length, so keeping the place could be a few seconds out.
- Memory on Kobo with many large feeds. Feeds of 1.2 to 2.6 MB were seen, and the service limit is 320 MB.
