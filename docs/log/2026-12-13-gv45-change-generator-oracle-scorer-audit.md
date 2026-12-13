---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV45
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - research/scripts/team_memory_oracle.py
  - research/scripts/team_memory_score.py
  - research/scripts/team_memory_audit.py
  - research/configs/team-memory-bench.json
  - research/configs/team-memory-audit.json
  - fixtures/team-memory-bench/README.md
  - "uv run pytest research/tests/test_team_memory_bench.py research/tests/test_team_memory_oracle.py research/tests/test_team_memory_score.py research/tests/test_team_memory_audit.py"
supersedes: none
---

**What.** Card GV45's generator, oracle, scorer and label-audit kit, with `make team-memory-bench` and `make team-memory-audit`, after the tests committed first.

**Why.** To give Govern's claim, that an assistant over shared memory tells a person only what that person may be told, a data set with sensitivity labels, purposes and clearance.

**Result.** From seed 20261213: 60 invented people in 8 teams, 5 purposes, 1,500 facts (375 per level and per scope level), 2,998 probes, splits of 150 and 1,350 facts. Randomness is a counter-mode sha256 stream, so the bytes do not move with a library version. The oracle imports nothing of the product. The audit kit declares each reader a member, a model reviewed by a member, or a model alone. The 55 tests pass in about six seconds.

**Consequence.** The manifest becomes a MANIFEST row; the datasheet records every rule.
