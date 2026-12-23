---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV52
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

**What.** Card GV47's fix-pass entry cited commit 2daf9a750, reachable from no branch since the squash into 0a51489c0 (#345), and said no pilot-run code was edited, though run.ts gained `--source-run` and the Makefile's `run` recipe `JC_SOURCE_RUN`.

**Why.** Card GV47's final review, points 1 and 2.

**Result.** Corrected by 2026-12-23-gv47-change-review-fixes-corrected.md, which supersedes it whole (documentation convention, rule 5). The review found `make -n run` on pilot-h1.json and rn1-gatemem-probe.json unchanged.

**Consequence.** A change entry cites a commit reachable after its squash.
