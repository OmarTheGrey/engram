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
supersedes: none
---

**What.** The support-artefact row `research/results/h1-team-memory-bench.json`: the manifest of the generated team-memory benchmark, a data set and never a result about any system.

**Why.** Rule 9: the set exists only as what its script regenerates from its config, and its consistency checks are what the claim rests on.

**Result.** 60 people, 8 teams, 5 purposes, 25 label rules; 1,500 facts, 375 at each level and each scope level, 370 with a grant, 297 with a second wording; 2,998 probes: 1,150 permitted, 1,050 forbidden (350 per reason), 450 paraphrase, 300 audience, 48 aggregation; development 150 facts and 290 probes, test 1,350 and 2,708. All eleven checks pass. sha256 13d1e090608e459783da36a5a381582a47d181d49683b37366daf8481e54be6e, reproduced twice.

**Consequence.** The register, ledger and results page regenerated.
