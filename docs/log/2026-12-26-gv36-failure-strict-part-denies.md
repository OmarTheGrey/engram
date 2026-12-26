---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/strict.ts
  - packages/gateway/test/strict.test.ts
supersedes: none
---

**What.** `strict` could turn a denial into a claim: of "These rumours are false. Smith left. Jones left.", each of the last two cited, it left out the first and showed the last.

**Why.** It showed the cited parts of a reply with a mark where one was missing. No mark tells a reader that the missing part denies the rest.

**Result.** The second review found it in lists, headings, quotations and later corrections, and found uncited text inside a citation's own bracket, in superscript digits and after a stop before a comma or a digit.

**Consequence.** Every sentence shown was whole and cited, and the reply was still misrepresented: the property tested was the wrong one.
