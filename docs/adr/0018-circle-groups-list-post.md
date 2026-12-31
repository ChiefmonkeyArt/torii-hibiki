# ADR-0018: Circle is groups, a list and the whole post

- **Status:** Accepted. The owner saw three working layouts on 31 December 2026 and chose the second: "definitely go for 2 you can delete the others"
- **Date:** 2026-12-31
- **Ships in:** v0.2.30

## The problem

Circle showed two or three large cards at a time. Each carried its pictures, two replies and every button, so finding a post meant a lot of scrolling, and the panel on the right stayed empty until something was picked.

## The decision

1. **Three columns.** Groups on the left, one-line posts in the middle, the whole post on the right with its replies and a reply box that is always in view.
2. **Every row shows who wrote it:** profile picture and display name, then the first words, what is attached, the number of replies and the age. Pictures, links and buttons live in the post.
3. **The order is still the owner's own signal.** Groups only filter it, except "Most discussed" (10 replies or more), which sorts by replies. Counts cover the posts that are loaded. "Most active today" lists up to eight people.
4. **A post with a content warning shows only the warning in its row**, and stays covered in the post until asked for.
5. **Words you typed are never lost.** Each post, and each comment you answer, keeps its own half-written reply while Hibiki is open, whether you move by mouse, arrows, J or K. This replaces point 2 of ADR-0017, which kept you on the post until you cleared the box. In Circle, Escape therefore goes back to the list and leaves the post open. Drafts live in memory only: a reload clears them.
6. **Circle keeps its own column width** (`csplit`), apart from the other sections.
7. **Narrow windows:** below 1,180 pixels the groups become icons. Below 861 they become a strip and the post opens over the list.

## Size

The 50 KB limit of ADR-0006 stays. The kit names are written once per part instead of twice, and the replies inside cards are gone, because no page shows them now.
