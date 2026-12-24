---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - packages/core/test/property/principal-snapshot.test.ts
  - packages/core/test/unit/plane/guard-work.test.ts
supersedes: none
---

**What.** The registered bytes after card GV51, run before and again after the rebase onto GV8, alike. The nineteen runner fixtures replayed and `make bench BENCH=gatemem`: zero new calls, each exit 0, predictions sha256 9f24b09c as before. Twelve MANIFEST rows rerun by their scripts, byte for byte: h1-gatemem-reach, h1-mem-inv-admission, h1-c4-walk, h1-refusal-leaks, h1-leakage, h1-quint-trace-replay, h3-l9-grounding, h1-drift-fixture, h1-audit-report, h1-consent-gate, h3-erasure-receipt, h1-gate-mutation-audit (35 of 37 mutants killed, as committed). The erasure-residue rows were not rerun: no migration here.

**Why.** The plan's rule 7: no option, decisions byte for byte.

**Result.** No registered result moved. Three GateMem rows first failed for want of the pinned data in a new worktree (copied from the main checkout's `.engram/upstream`), the mutation audit once for log entries edited while it ran.

**Consequence.** No measurement entry from this card.
