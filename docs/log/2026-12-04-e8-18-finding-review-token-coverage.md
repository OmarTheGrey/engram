---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** Review finding 4: widenings, grants, admissions, supersede closes and conflict closes ran with no token, and plans were generic.

**Why.** Under delegation they are irreversible acts the agent takes alone (the orchestrator's decision on the review of 2026-12-04).

**Result.** Tokens and destructiveHint on memory_approve, memory_promote, memory_grants, memory_procedure_admit, a closing memory_supersede and memory_resolve_conflict (and memory_procedure_check); plans name the items, the grants, the closes, the refusal's one outcome, and the retention rules for a sweep. Plans read only what the actor may see, so hidden and unknown ids plan alike. The test fails with the grants plan removed.

**Consequence.** Backlog row for a dry run of a retention sweep.
