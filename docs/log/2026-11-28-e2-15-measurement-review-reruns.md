---
date: 2026-11-28
author: claude-agent
type: measurement
card: E2.15
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/scripts/reproduce.py
supersedes: none
---

**What.** After the review fixes (the taint following lineage, the demoted close) and the merge of main, the rows the orchestrator named rerun alone, one at a time, through `reproduce.rerun_row`.

**Why.** Following lineage adds a check on first writes carrying grants, a path GateMem and the leakage suite reach.

**Result.** 5 of 5 regenerated to their recorded sha256: h1-gatemem-reach (9607555c3c9d), h1-mem-inv-admission (bed41bee4be4), h1-leakage (a23b1a8478d7, the value main's MANIFEST now records), h1-quint-trace-replay (07be0d26f101) and h1-gate-mutation-audit (842da60481d3).

**Consequence.** No registered byte moves; h2-frontier-axes stays with the orchestrator's single `make test-repro`.
