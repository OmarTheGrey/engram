---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV51
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-23-gv47-change-review-fixes.md
  - docs/log/2026-12-23-gv47-finding-final-review-follow-ups.md
  - packages/runner/scripts/run.ts
  - Makefile
supersedes: none
---

**What.** Two facts of card GV47's fix pass entry corrected. First, the commit it cites for the failing tests, 2daf9a750, was on the card's branch before its squash into 0a51489c0 (#345) and is reachable from no branch: `git branch -a --contains 2daf9a750` lists none. Second, its line "Pilot-run code edited: none" is wrong: run.ts gained `--source-run` and the Makefile's `run` recipe `JC_SOURCE_RUN`, and both run for every pilot config.

**Why.** GV47's final review, points 1 and 2; entries are immutable, so the correction is a new entry beside it.

**Result.** The tests that failed first are in 0a51489c0 itself. The review found `make -n run` on pilot-h1.json and rn1-gatemem-probe.json's replay unchanged, so the edit moves no pilot command: the flag adds an argument only when `JC_SOURCE_RUN` is set.

**Consequence.** A change entry cites a commit reachable after its squash, or none.
