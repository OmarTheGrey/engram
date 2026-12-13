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
supersedes: none
---

**What.** Four rules of the benchmark's oracle that another builder could have chosen otherwise: the person a person-scope fact is about is admitted to it for every purpose; a person's clearance is the higher of their team's and their role's; before an audience, a fact may be given only when every member is admitted; a grant to a team or role reaches every member and never lifts clearance.

**Why.** Each is plainer or stricter than its alternative: the minimum over groups would clear no director above their team, and a majority rule for audiences would leak to the minority.

**Result.** The datasheet states the rules in six sentences and a test shows each on a hand-built organisation; the working name team-memory-bench was kept.

**Consequence.** A product tested against the set is judged by these rules, which the lead may change by a new config version.
