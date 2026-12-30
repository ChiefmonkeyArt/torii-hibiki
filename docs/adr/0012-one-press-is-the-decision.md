# ADR-0012: One press is the decision

- **Status:** Accepted. The owner asked for this on 30 December 2026: "single clicks everywhere with instant action once a user has signed in... instant zaps too"
- **Date:** 2026-12-30
- **Ships in:** v0.2.21
- **Changes:** ADR-0001 section 9 (the shell asks before every publish, and one-tap zaps wait 3 seconds with an Undo) and ADR-0011 decision 3 (separate switches for likes and reposts)

## The problem

A repost was confirmed twice: once in Hibiki, once in the signer. The question in Hibiki repeated what the button had just said.

## The decision

1. **Likes, reposts, replies, quotes and posts go out on one press.** The result shows at once. If it fails, or the signer declines, it is taken back and any words written are returned.
2. **The browser confirms the press.** The page inside the frame is not trusted, so the shell skips its question only when the browser reports a real press or key a few seconds earlier (`navigator.userActivation`). Without one, the shell asks as before. Any other kind of event always asks.
3. **Zaps from a connected wallet are paid at once,** by tap or from the amount sheet, inside the owner's own limits (21 sats a tap; asks above 1,000 sats a zap or 10,000 a day unless changed). The 3 second Undo is gone. Beyond a limit Hibiki still asks once. Sheet zaps now count towards the day.
4. **With no wallet connected there is no question,** because the only result is an invoice, which the owner pays in their own wallet. A browser wallet (WebLN) follows the same limits.
5. **One switch, "Ask before publishing",** on Your signal, replaces the two switches and the tick box. It starts off.
6. **Signer apps are told about reposts of articles and videos (kind 16) when they pair,** so they can be allowed up front with the rest.

## What Hibiki cannot do

The signer keeps its own rules. A browser extension that asks for each kind of event will ask until the owner allows that kind for Hibiki. Hibiki must not try to get round this.

## What it costs

- A mistaken press publishes, and a mistaken tap on the bolt spends the tap amount. A zap cannot be undone.
- If the page inside the frame were ever taken over, it could misuse a press to publish something else, or to zap someone else within the limits. The signer, the limits and the wallet's own budget are what remain. Owners who want the question back have the switch, and can lower the limits.
