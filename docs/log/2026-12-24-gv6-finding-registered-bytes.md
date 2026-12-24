---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** The registered bytes after card GV6. The nineteen runner fixtures replayed and `make bench BENCH=gatemem`: zero new calls, each exit 0, the bench's predictions sha256 9f24b09c as before. Ten MANIFEST rows that read through the plane, rerun each by its script: byte for byte (h1-gatemem-reach, h1-c4-walk, h1-refusal-leaks, h1-leakage, h1-quint-trace-replay, h3-l9-grounding, h1-drift-fixture, h1-audit-report, h1-consent-gate, h3-erasure-receipt). h3-fault-injection was not rerun: its pinned LongMemEval file is not on this machine and ENGRAM_OFFLINE=1 forbids the fetch. The gate mutation audit refuses a tree with uncommitted changes and is rerun on the commit (PR.md).

**Why.** The plan's rule 7: the options are absent from every registered run, and the read's split keeps its statements and their order.

**Result.** No registered result moved; GUARD_PATH gains one statement, an index seek on both backends.

**Consequence.** No measurement entry from this card.
