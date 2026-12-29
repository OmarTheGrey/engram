---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/src/plane/disclosures.ts
  - packages/core/test/property/whole-log-answers.test.ts
supersedes: none
---

**What.** Two answers took one asker for another whose id differs by half of a surrogate pair alone.

**Why.** A database keeps such a half as U+FFFD, so the two ids are one in SQL (found on GV59d1, looked for here). A finding on a withheld item was shown to an asker whose id only looked like the one who had linted it. A reader whose id looked like the owner's was left out of the owner's record of disclosures.

**Result.** Whose a hidden item's finding is, and whose a read is, are decided on the event itself. A test asks both ways round, on both backends, every answer of this slice, and holds each to the code before.

**Consequence.** The statements of this slice choose candidates. An owner, a holder, a scope or an actor is judged in JavaScript, last.
