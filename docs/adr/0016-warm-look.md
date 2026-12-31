# ADR-0016: A warm look, the resonance mark and new fonts

- **Status:** Accepted. The owner approved the final mockup on 31 December 2026
- **Date:** 2026-12-31
- **Ships in:** v0.2.27

## The problem

The default theme was mint and blue and looked cold. The 響 mark was hard to read at small sizes, and most readers could not tell what it was.

## The decision

1. **Light** is cream with a plum accent, flat, with no blur or shadow. **Dark** is a sunset that fades from orange to deep brown, with a coral accent. All colours are named once in `web/hibiki.css`; other files use the names.
2. **The mark is a gate with the rings of its resonance.** One colour in the top bar and the empty panel, full colour on the home screen icon, one ring in the browser tab, and a painted version on the sign-in page. The name Hibiki stays: 響き means resonance.
3. **Text is Plus Jakarta Sans** (OFL 1.1), one variable file cut to Latin letters. It replaces both Noto files and the 響 file.
4. **Headlines are Plebeian Console** by Chiefmonkey (OFL 1.1). `--hd`, `--hw` and `--hs` in `web/hibiki.css` set the headline font, weight and thickening. Characters it lacks fall back to Plus Jakarta Sans. Its licence is `web/fonts/OFL-plebeian-console.txt`.
5. **Content first:** the lead photo shows on phones too, Today has three columns on a wide screen, a post's actions stay on one row, and the main controls are 44 pixels tall.
6. **The slogan is "Be your own algorithm"**, chosen by the owner. It sits under the name on the sign-in page. One sentence and four short phrases replace the three boxes there. Hibiki does not learn by itself, so the page says it improves as you tune it. Inside the app the content still comes first, as in ADR-0001.

## Checks

The tests fail if a stylesheet names a font that is not bundled, if text or button colours fall under a contrast of 4.5 to 1, or if the installer does not check and copy the new pictures. The page limits of ADR-0006 and ADR-0014 are unchanged.
