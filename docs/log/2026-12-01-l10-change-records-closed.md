---
date: 2026-12-01
author: claude-agent
type: change
card: L10
chapter: implementation
pillar: research
hypothesis: H3
evidence:
  - docs/decisions/0008-two-tier-lints.md
  - docs/tasks/backlog.md
  - AGENTS.md
  - docs/tasks/L10.md
supersedes: none
---

**What.** The records closed (step 6): ADR 0008's amendment of 2026-11-21 says item 44 is done by this card, the backlog row "The contradiction prompt's change" is marked done, and AGENTS.md (with CLAUDE.md) gives the L3 pilot's count as 18 calls per seed, 54 in all.

**Why.** The amendment said "Not done yet" and the command list stated the old count, which `make run CONFIG=research/configs/l3-pilot.json COUNT=1` no longer prints.

**Result.** The pre-registration needed no edit: its H3 metric already states that a later update counts and that the cassettes are recorded again before H3's runs. `docs/tasks/PC8.md` still says the pilot counts 51 calls; it is outside this card's files and is left to the orchestrator.

**Consequence.** Card PC8 may run the L3 pilot.
