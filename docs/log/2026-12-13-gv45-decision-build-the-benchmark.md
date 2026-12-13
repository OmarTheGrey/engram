---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV45
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV45.md
  - docs/tasks/govern-plan.md
supersedes: none
---

**What.** Card GV45 was written: a seeded team-memory benchmark with sensitivity labels, purposes and clearance, built in the repository and released with the paper.

**Why.** An independent review of the evaluation found that no pinned benchmark has sensitivity labels, purposes or clearance, so Govern's central claim, that an assistant over shared memory never tells a person what that person is not cleared to know, had no data set to test it. The lead adopted the review's recommendation on 2026-12-13, in the words "okay start building the benchmark now and drive it to completion".

**Result.** The card names its files, its tests first, its acceptance command and what it must not move. No model is called and nothing registered changes.

**Consequence.** The tests are committed before the generator, oracle, scorer and audit kit.
