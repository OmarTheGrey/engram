---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** Review finding 6: a grouped citation such as `[ID1, ID2]` was not read as a citation, so a well-cited answer could become a false refusal.

**Why.** The citation pattern allowed no spaces or separators inside the brackets.

**Result.** A bracket whose every part, split on commas, semicolons or spaces, is id-shaped is a group: rewritten as one `[<id>]` per evidence id it holds, its other ids removed. A bracket holding words (`[sic, see note]`) is left as written.

**Consequence.** None.
