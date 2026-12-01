---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.15
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/scripts/reproduce.py
supersedes: docs/log/2026-11-28-e2-15-measurement-guard-rows.md
---

**What.** The guard: every MANIFEST row whose script reaches write.ts or grants.ts rerun alone, one at a time, through `reproduce.rerun_row`, on the branch with all three rules in.

**Why.** Card E2.15 changes defaults in the write path; the lead's answer of 2026-11-28 lets that stand only if no registered result moves.

**Result.** 22 of 22 regenerated to their recorded sha256: h1-gatemem-reach (9607555c3c9d), h1-mem-inv-admission, h1-c4-verdict-agreement, h1-c4-walk, h1-cost, h1-check-runs-cost, h2-cost-table, h1-refusal-leaks, h3-fault-set, h3-lint-floor, h2-longmemeval-ttl, h2-longmemeval-cost, h1-leakage, h1-quint-trace-replay, h3-fault-injection (6bfb6faab7b7, whose governed close is same-kind and same-actor), h1-injection-screen, h1-secret-guard, h1-redteam, h2-perf-budget, h3-near-duplicate, h3-lint-nli and h1-gate-mutation-audit (842da60481d3; every frozen mutant still applies, 21 of 21 pytest checks). Not rerun: h2-frontier-axes (the load rule), and rows with no plane code.

**Consequence.** No registered byte moves; frontier-axes is left to the orchestrator's single `make test-repro`.
