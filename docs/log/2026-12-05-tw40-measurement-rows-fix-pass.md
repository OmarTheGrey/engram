---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW40
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-consent-gate.json
  - research/configs/consent-gate.json
  - research/results/h1-policy-cases.json
  - research/configs/policy-cases.json
  - research/results/h1-gate-mutation-audit.json
  - research/configs/gate-mutation-audit.json
  - research/results/h3-erasure-receipt.json
  - research/configs/erasure-receipt.json
  - research/results/h1-quint-trace-replay.json
  - research/configs/quint-trace-replay.json
  - research/results/h4-request-identity.json
  - research/configs/h4-request-identity.json
  - research/results/h1-check-runs-cost.json
  - research/configs/h1-check-runs-cost.json
  - research/results/h2-longmemeval-cost.json
  - research/configs/h2-longmemeval-cost.json
  - research/results/h4-holm-levels.json
  - research/configs/h4-holm-levels.json
  - research/results/h4-power.json
  - research/configs/h4-power.json
  - research/results/h2-frontier-axes.json
  - research/configs/frontier-axes.json
  - research/scripts/reproduce.py
supersedes: none
---

**What.** The rows the review named, rerun on the fix pass's final code (commit 328ea7c8, over main at 01f70437), each into a scratch file and compared with its MANIFEST sha256.

**Why.** The review found six of them were not completed in the first pass, and its own reruns ran over an older main, so they are void.

**Result.** Equal to MANIFEST: h1-consent-gate 3b0a06f4, h1-policy-cases 4421fd16, h1-gate-mutation-audit 842da604 (first refused on uncommitted docs, then failed its baseline: a failure entry), h3-erasure-receipt 1c595a12, h1-quint-trace-replay e57b83a4, h4-request-identity 1b7335c1, h1-check-runs-cost fd5a2507, h2-longmemeval-cost 529b1450, h4-holm-levels dcacf0c9 (23 minutes), h4-power 852a6776. Moved: h1-leakage and both residue rows (their entries). h2-frontier-axes, run alone with two workers, finished in 176 minutes: 5f208b78, equal.

**Consequence.** Only the three moved rows change in MANIFEST.
