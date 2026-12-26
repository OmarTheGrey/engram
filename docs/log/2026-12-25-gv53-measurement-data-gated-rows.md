---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: GV53
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-redteam.json
  - research/results/h2-longmemeval-ttl.json
  - research/results/h3-fault-injection.json
  - research/results/h3-fault-set.json
  - research/results/h2-longmemeval-cost.json
  - research/results/h2-label-audit-longmemeval.json
  - research/results/h2-frontier-axes.json
  - research/results/h1-pilot-design.json
  - research/configs/redteam.json
  - research/configs/h2-longmemeval-ttl.json
  - research/configs/h3-fault-injection.json
  - research/configs/h3-fault-set.json
  - research/configs/h2-longmemeval-cost.json
  - research/configs/label-audit-longmemeval.json
  - research/configs/frontier-axes.json
  - research/configs/pilot-design.json
  - research/scripts/redteam.py
  - research/scripts/h2_longmemeval_ttl.py
  - research/scripts/h3_fault_injection.py
  - research/scripts/h3_fault_set.py
  - research/scripts/h2_longmemeval_cost.py
  - research/scripts/label_audit_draw.py
  - research/scripts/frontier_axes.py
  - research/scripts/pilot_design.py
supersedes: none
---

**What.** The data-gated rows reproduced. The pinned data was fetched by the repository's own steps, ENGRAM_OFFLINE unset for the fetch alone: LongMemEval's cleaned S split (`h2_longmemeval_ttl.py --fetch-only`), the deepset and Lakera payloads (`redteam.ts --fetch-only`) and tau2-bench's airline split (`pilot_design.py`'s pinned file). Each row was then rerun by its script with ENGRAM_OFFLINE=1: h1-redteam, h2-longmemeval-ttl, h3-fault-injection, h3-fault-set, h2-longmemeval-cost, h2-label-audit-longmemeval, h2-frontier-axes and h1-pilot-design, each byte for byte its MANIFEST sha256.

**Why.** The lead, 2026-12-25: "i approve downloading the benchmark data, also do the next 8 cards and then report back when youre done with next steps". Cards GV6 and GV8 could not rerun two of these.

**Result.** Eight of eight match, and match again on the card's final code; no committed result moved. No executable, weights or listing fetched.

**Consequence.** These rows rejoin every later card's registered-bytes check.
