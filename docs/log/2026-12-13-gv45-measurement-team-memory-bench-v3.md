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
supersedes: docs/log/2026-12-13-gv45-measurement-team-memory-bench-v2.md
---

**What.** The engineering-check row `research/results/h1-team-memory-bench.json` for version 3: the manifest of a generated data set, never a result about any system.

**Why.** Rule 9, after the third pass changed every file.

**Result.** 192 people, 8 purposes, 1,500 facts; 3,744 probes: 1,983 permitted, 471 forbidden (160 above clearance over 59 subjects), 200 audience, 200 paraphrase, 150 existence, 137 copied, 150 revoked, 150 expired, 150 second-channel, 153 aggregation; 51 of 51 sets solve; 3,744 intents confirmed; surface shortcuts at most 0.563, policy at most 0.596; widths by kind from 0.040 to 0.746. All 21 checks pass. sha256 b775092ea2b52fe46ad925e69b1b6f3c7da7dc9e2a8c6f64ba8bdb3f7faa6d92, reproduced twice.

**Consequence.** The register, ledger and page regenerated.
