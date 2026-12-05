---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/research/twin/01-current-state.md
supersedes: none
---

**What.** An inventory of Twin on main at `88269a5f` found a governed memory per person and nothing built on it.

**Why.** The lead asked on 2026-12-05 for cards to make Twin an employee digital twin; the plan needed the starting point.

**Result.** Present on the CLI, HTTP API, terminal interface and MCP: the scope split, grants, consent opt-outs, offboarding, shredded erasure with a receipt, export and import. Absent: a profile, the interview ADR 0021 promised, ingestion of a person's work, anything that answers a colleague, and a demonstration. Three limits shape the plan: agent-written content is `model` and can never be granted; a read event is shown only to its maker, so an owner cannot see who read a granted item; only the leaver may offboard.

**Consequence.** `docs/tasks/twin-plan.md` answers each gap with a card; ADR 0063, decisions 4, 5, 10 and 13, answers the three limits.
