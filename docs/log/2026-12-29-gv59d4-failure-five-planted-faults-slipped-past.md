---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/whole-log-answers.test.ts
  - packages/server/test/stepped-audit.test.ts
supersedes: none
---

**What.** The review planted five faults that the tests let through: a check shared across pinned keys, steps taken under noninterference, an idle check never dropped, why-not ignoring its purpose, and an ended withhold still hiding its item.

**Why.** The tests asked for each answer in its ordinary form alone.

**Result.** Each has a test now, the noninterference one on both backends. Withholds in the generated logs end, some before they are asked about, and why-not is asked plainly and for a purpose, of every item. The comparison has a time limit of its own, since a busy PC ran past the common one.

**Consequence.** All five were planted again and caught.
