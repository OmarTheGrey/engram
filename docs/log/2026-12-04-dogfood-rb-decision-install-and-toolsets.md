---
date: 2026-12-04
author: claude-orchestrator
type: decision
card: DOGFOOD-RB
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/dogfood-runbook.md
supersedes: none
---

**What.** Three choices for the dogfood, decided by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). One: the MCP entry, skill, rules and hook are installed at user level, so no project file holds a member's paths or principal. Two: the agent runs without the `audit`, `data`, `keys` and `machine` toolsets. Three: members make the grants themselves.

**Why.** A review found three risks: a project-level install writes personal paths into `.claude/settings.json`, which this repository tracks (rule 12); an agent with every tool could erase the person scope, weaken the hook or open a log in a second process; the report cannot tell an agent's grant from its owner's.

**Result.** The run book follows all three; the trimmed listing (28 tools) was rehearsed.

**Consequence.** These choices bind this run only.
