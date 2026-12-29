---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/adapters/src/letta/index.ts
supersedes: none
---

**What.** `engram doctor` stays over the half second a command is given.

**Why.** It writes, reads and deletes in a real store of each kind, and the Letta probe was then sixteen git processes that follow one another.

**Result.** Timed in alternation with the version before, it took a little over half as long, 1.7 to 2.3 s on a busy machine, before the review's shorter chain (`2026-12-28-gv59c-failure-doctor-chain.md`). The git chain alone is about 0.9 s and loading Mem0 0.25 s. The first line is now printed at once and each line as its check ends.

**Consequence.** It goes on the card's list of exceptions unless a probe may be dropped, which is not this card's to decide.
