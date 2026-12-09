---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/notices.ts
  - docs/log/2026-12-06-tw8-failure-side-table-residue.md
supersedes: none
---

**What.** The notices are a projection over the log: an allowed event whose reason ends with the clause is part of the notice of its plan; a seen mark is a gate event `engram/notice/seen`; card TW40's agent declarations, kept in their rows, are folded in under the opt-out's id. No table, no migration.

**Why.** Every act's events are already in the log, chained and redacted at offboarding with the person; a side table would need a migration and an erasure entry, and card TW8 met side-table residue in the receipt's byte check.

**Result.** One list on the profile, `twin_notices` and `engram notices`. Seen marks raise no notice of their own.

**Consequence.** Card TW24's batch acceptance (#302) merged first; its notice event (`engram/approval/batch-delegated`) is folded in as act `approval-batch`, with no plan, at the rebase onto 1f00fa9e.
