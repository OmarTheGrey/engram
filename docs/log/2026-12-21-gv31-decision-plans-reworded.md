---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane.ts
  - packages/core/src/policy/person-acts.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Under the option core words a person act's plan by its row's id alone, without "set at seq N" or "declared at seq N": `PlaneDeps.planSeqs` false, set by the opener under `responses.noninterference`. Declared `reworded`.

**Why.** It was kept because a delegated act names it word for word; but the seq moved the decision (today's failure entry). The id is as unique as the seq: each withhold, pause, opt-out and mark gets a new one. Rewording in core keeps every decision and removes the position, reversing the plan part of the 2026-12-14 entry kept-plan-and-guard (its guard part stands).

**Result.** Without the option the plans are as before, byte for byte; a plan worded before the option was turned on is stale under it.

**Consequence.** Card TW62's plan words take a flag; its tests and the delegation invariant are unchanged.
