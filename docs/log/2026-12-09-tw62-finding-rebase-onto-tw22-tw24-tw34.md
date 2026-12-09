---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tools/ingest.ts
  - packages/core/src/plane/notices.ts
  - docs/decisions/consistency.md
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** The rebase onto 1f00fa9e (cards TW22, TW24 and TW34) conflicted in `memory_ingest`, the skill's call parser, two tests, AGENTS.md, ADR 0060 and the consistency matrix.

**Why.** Card TW22 gave `memory_ingest` `me` and `include_received` with a confirm plan of its own; card TW34 took consistency row I15; card TW24 added an ADR 0060 amendment and a notice of an agent's batch act.

**Result.** `memory_ingest` plans either act or both (a stage as the person, others' words received); this card's consistency rows are I16 and I17, the pairs checked 210; both ADR 0060 amendments kept; card TW24's notice folded into the notices projection, as the coordinator asked.

**Consequence.** The leakage row, the register and the results page were regenerated on the new base. Two erasure residue rows briefly named a commit outside the history; `test_research_scripts.py` caught it and they were restored.
