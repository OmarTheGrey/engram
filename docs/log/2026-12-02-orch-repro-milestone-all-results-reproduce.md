---
date: 2026-12-02
author: claude-orchestrator
type: milestone
card: none
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** A full `make test-repro` on main at #215 (109a4649), the closing round's last code merge, run serially on the development machine.

**Why.** Absorb plan 2 and the closing round moved many MANIFEST rows one card at a time; each card reran only the rows it reached. This run checks every row together.

**Result.** 39 of 40 rows reproduced in the run (128 minutes); `h2-cedar-properties` failed only because its pinned cvc5 could not be fetched (see the failure entry of today). With the same pinned cvc5 copied from another worktree's `.engram/upstream`, the row reran alone to 9e6d4084, its MANIFEST sha256. So all 40 rows reproduce byte for byte. #216 changed no result.

**Consequence.** The results register and claims ledger rest on bytes that reproduce on main before the pilots.
