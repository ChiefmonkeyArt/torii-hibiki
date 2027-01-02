# ADR-0029: Today finds the big story and keeps itself up to date

- **Status:** Accepted (the owner, 2 January 2027: "the layout is good... it just needs to be a bit more visual", then "Make the big story pick its own thumbnails from the source posts")
- **Date:** 2027-01-02
- **Ships in:** v0.2.44
- **Changes:** ADR-0006 (all page files together: 120 KB becomes 124 KB, gzip)

## The problem

Today showed one large picture, six posts and some links, and did not change until it was opened again. On 1 January many people in the owner's circle posted about the same security incident, and Today showed those posts as unrelated.

## The decision

1. **The node finds the big story.** It takes posts since yesterday and looks for a name that many people you follow use at once and hardly used in the week before: at least 5 people, at least 3.5 times the usual share, more than half of them writing it as a name. Fewer people need a sharper rise. Greetings, days and months never count. This is counting, not AI, and runs on the node.
2. **Posts your circle reposted join the story** but cannot create one. So do posts that quote a story post.
3. **The lead is the post people react to and quote most.** When the story is about someone in your circle, their own words come first, with their latest post under them.
4. **Thumbnails come from the source posts:** up to three, one a person, in order of how much the post is talked about. A post's own picture first, then its video's, then the preview of the page it links to. If there are fewer than three, pictures in replies by people you follow are used. Posts with a content warning never give one.
5. **No QR codes as thumbnails.** The node looks for the three corner squares of an upright code that takes up at least about a third of the picture. It does not read the code. A small code inside a photo or artwork is fine, and anything subtler is left to the reader. The post itself still shows all its pictures.
6. **On an ordinary day** the same place shows the post your circle talks about most, with replies to it.
7. **Below it:** Rising now (most reactions an hour, under 8 hours old), the newest pick from News, Watch, Listen and Read, and earlier posts worth a look. Happening now, at the side, lists replies and zaps by people you follow.
8. **It stays fresh while you look.** Every 30 seconds the page asks for new counts, and the node asks the relays about the posts on the page only, at most every 25 seconds however many pages are open. A hidden tab asks for nothing. New posts wait behind a button, so the page never moves while you read.

## What it costs

Today takes about 0.5 seconds to build, as before. Pictures are checked once and the answer is kept with the picture cache. The first view after a restart may wait up to 2 seconds for them.

## Limits

- It finds names, not subjects: a story people tell without a shared name is missed.
- A tilted, round or heavily decorated QR code may still be shown, and so may the first picture of a video.
- Only one story is shown.

## Checked with

The owner's own circle on 2 January 2027. The story was found as "alby", 32 people and 42 posts, led by Alby's announcement. The next word scored less than half as much. Among 28 real pictures from these posts, the check flagged only the one that is a payment code.
