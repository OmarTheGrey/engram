---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/answer-record.ts
  - packages/core/src/plane/hold.ts
supersedes: none
---

**What.** Card TW62 (a plan route checked in core, `engram/delegated/plan` and `/stale`, a notice list) was in review and not merged at the final rebase. This card follows card TW24's pattern: the MCP tool binds core's plan words (`holdPlans`, each held answer's `plans`, each mark's `plan`) with a confirm token, the act pins `reviewed_version`, and core appends one notice event under `engram/hold/delegated`, naming no scope, as TW24's `engram/approval/batch-delegated`.

**Why.** The brief: use TW62's mechanisms if merged, else the confirm-token pattern with a named seam.

**Result.** `holdNotice` in `answer-record.ts` is the seam: TW62's notice list folds it in as it folds TW24's, and `holdPlans` words fit its `plans`.

**Consequence.** Whichever of TW62 and TW18 merges second adds the fold.
