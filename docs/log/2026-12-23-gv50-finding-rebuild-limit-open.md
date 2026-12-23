---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV50
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - docs/architecture.md
supersedes: none
---

**What.** The epoch's identity does not close GV4's rebuild limit: a `rebuild()` on another handle repairing a projection edited by hand appends nothing and changes no epoch event, so this handle keeps its snapshots of the edited rows until a reach-changing event.

**Why.** GV4's generation value would have closed it at the cost of a migration and an extra write on every reach-changing append.

**Result.** Stated in `principal.ts` and `docs/architecture.md`; `engram log verify --projection` still names such an edit.

**Consequence.** A later card may add a rebuild counter to `projection_head` with a migration.
