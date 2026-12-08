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

**What.** Review finding 2: prose whose only citation sat inside a sentence the model itself marked `[inference]` rendered as an answer.

**Why.** Any inline citation counted, wherever it stood.

**Result.** An answer now needs a sentence outside an inference mark that cites the evidence inline; otherwise it is the refusal. An id cited inside an inference sentence still appears among the sources when the answer stands on another sentence.

**Consequence.** None beyond the contract, whose text now says a citation counts only where it is written.
