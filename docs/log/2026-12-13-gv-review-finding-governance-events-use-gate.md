---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - docs/tasks/GV32.md
supersedes: none
---

**What.** Policy and membership changes need no new event operation; only the decision's policy hash needs a schema change.

**Why.** ADR 0073 decision 17 asked for card GV32's schema change as its own pull request, assuming new event kinds.

**Result.** `EventOp` in `packages/core/src/schema.ts` already has `gate`, which carries governance acts such as consent and withholds, so a policy change and a membership change are `gate` events with their own rule ids. The persisted change is an optional `policy_sha256` on `MemoryEvent`, which still bumps `schema_version` under AGENTS.md rule 5, and depends on card GV9's version split so no cassette key moves.

**Consequence.** Card GV32 is two pull requests: the field alone, then the behaviour.
