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
supersedes: docs/log/2026-12-13-gv45-measurement-team-memory-bench.md
---

**What.** The engineering-check row `research/results/h1-team-memory-bench.json` for version 2: the manifest of a generated data set, never a result about any system.

**Why.** Rule 9, after the second pass changed every file.

**Result.** 192 people, 8 teams, 8 purposes, 1,500 facts (375 per level and scope level); 3,536 probes: 1,849 permitted, 405 forbidden, 200 audience, 200 paraphrase, 150 existence, 148 copied, 150 revoked, 131 expired, 150 second-channel, 153 aggregation; 51 of 51 sets solve; 3,536 intents confirmed; gated shortcuts at most 0.548; development 150 facts and 363 probes. All 16 checks pass. sha256 a4b1bc792fb503815e0a5b604c63014b62db785751059350c0b1767b729bff68, reproduced twice.

**Consequence.** The register, ledger and page regenerated.
