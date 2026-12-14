---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - "make test-repro"
  - research/scripts/results_io.py
supersedes: none
---

**What.** The first `make test-repro` in the card's fresh worktree failed its GateMem reach row: `.engram/upstream/gatemem` was missing and ENGRAM_OFFLINE=1 refuses the fetch.

**Why.** A new worktree holds no pinned benchmark data, and this card may use no network beyond git fetch. The failure is the data's absence, not the code: the row's script reads none of this card's files.

**Result.** The run was stopped; the pinned data (GateMem, LongMemEval, MEM-INV-Bench, the payload sets and cvc5) was copied from another worktree of this repository into the worktree's git-ignored `.engram/upstream`, where every script checks each file against its pinned sha256, and the run was started again.

**Consequence.** A builder's worktree needs the pinned data copied in before `make test-repro` runs offline.
