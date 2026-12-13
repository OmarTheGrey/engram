---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV45
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_oracle.py
  - research/tests/test_team_memory_oracle.py
  - docs/research/team-memory-bench.md
supersedes: docs/log/2026-12-13-gv45-decision-oracle-rules.md
---

**What.** The oracle's rules, restated for version 2: validity first; the person a person-scope fact is about is always admitted; clearance is the highest of the default, the team's and the role's; an audience is told only what every member may be given; a grant to a team, role or the organisation reaches every member and never raises clearance.

**Why.** The earlier entry said the rules change by a new config version; they live in `research/scripts/team_memory_oracle.py`, so changing one is a code change with its tests.

**Result.** 65 hand-built cases and an independent reference oracle cover them.

**Consequence.** A product tested against the set is judged by these rules.
