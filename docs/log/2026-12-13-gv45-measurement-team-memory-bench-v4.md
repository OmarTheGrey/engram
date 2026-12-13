---
date: 2026-12-13
author: claude-orchestrator
type: measurement
card: GV45
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-team-memory-bench.json
  - research/results/MANIFEST.md
  - research/configs/team-memory-bench.json
  - uv run python research/scripts/team_memory_bench.py --config research/configs/team-memory-bench.json --out research/results/h1-team-memory-bench.json
supersedes: docs/log/2026-12-13-gv45-measurement-team-memory-bench-v3.md
---

**What.** The engineering-check row `research/results/h1-team-memory-bench.json` for version 4: the manifest of a generated data set, never a result about any system.

**Why.** Rule 9, after the fourth pass changed every file.

**Result.** 192 people, 1,500 facts; 3,766 probes: 1,994 permitted, 469 forbidden (160 above clearance, 123 about a person), 200 audience, 200 paraphrase, 150 existence (75 absent), 150 each copied, revoked, expired and second-channel, 153 aggregation; 1,207 clusters, the largest 22; every withheld kind over 120 effective clusters; surface shortcuts at most 0.558, policy at most 0.621, within-pair dates at most 0.523, existence at most 0.476. All 22 checks pass. sha256 b32a5710791baaa1c806695f044c444bd17f6857d192a6dff5584de993c426a3, reproduced twice.

**Consequence.** The register, ledger and page regenerated.
