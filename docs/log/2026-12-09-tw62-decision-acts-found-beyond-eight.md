---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/consent.ts
  - packages/core/src/policy/withhold.ts
  - packages/cli/src/tools/ingest.ts
  - docs/decisions/XXXX-every-person-act-through-the-mcp.md
supersedes: none
---

**What.** Opened beside the eight: `memory_ingest` with `as_person` (card TW21's staging, act 1 by another tool); an agent's opt-out declaration with no end or past 30 days, and its withhold with no end, past 30 days or sensitive, or a pause with no end, each now a person act on a plan; within the bound unchanged. Owner acceptance (ADR 0049) and approvals (ADR 0053) were already open under delegation.

**Why.** Each refusal said only the person may; the lead said no exceptions.

**Result.** `engram/consent/agent-bound` and `engram/withhold/agent-bound` remain for an unplanned act beyond the bound.

**Consequence.** Rows staged as the person by an agent are not put in the person's source cache, so a later CLI stage may offer them again (a backlog row).
