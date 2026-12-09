---
date: 2026-12-08
author: claude-agent
type: finding
card: TW22
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/mail.ts
  - packages/ingest/test/mail.test.ts
supersedes: none
---

**What.** The quote stripping misses three forms the fixtures do not hold.

**Why.** The rules are heuristics over English, top-posted mail (`ownText` in `packages/ingest/src/mail.ts`).

**Result.** (1) An attribution in another language ("Le ... a écrit :", "Am ... schrieb") is not a cut, so the quoted text below it is kept unless each line starts with `>`. (2) A reply written below the quote (bottom-posting) is lost: the body is cut at the attribution above it. (3) A message with an HTML body and no plain-text part is read with no text (postal-mime gives `html` only; checked by parsing a one-part `text/html` message), so nothing of it is staged.

**Consequence.** Each is a candidate for a later card; until then a dry run shows what would be staged before anything is.
