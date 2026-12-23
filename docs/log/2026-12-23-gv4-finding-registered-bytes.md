---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/tests/test_h3_erasure_residue.py
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** The registered bytes after card GV4. The fourteen runner fixtures replayed and `make bench BENCH=gatemem`: zero new calls, every one exit 0. Fifteen MANIFEST rows whose scripts read through the plane, rerun each by its script: byte for byte (h1-gatemem-reach, h1-mem-inv-admission, h1-c4-walk, h1-refusal-leaks, h1-drift-fixture, h3-l9-grounding, h3-fault-injection, h2-longmemeval-ttl, h1-quint-trace-replay, h1-audit-report, h1-consent-gate, h3-erasure-receipt, h1-leakage, h1-redteam, h1-gate-mutation-audit). `make test-invariants`: exit 0.

**Why.** The plan's rule 7: decisions byte for byte, no option.

**Result.** No registered result moved. The two erasure-residue rows were not rerun (about 40 minutes): migration 15 adds to their searched counts, and their migration-count pin fails on this branch until the merge step regenerates them.

**Consequence.** No measurement entry from this card.
