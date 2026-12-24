---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV51
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - docs/tasks/GV51.md
  - docs/architecture.md
  - docs/log/2026-12-24-gv51-finding-carry-limits.md
  - docs/log/2026-12-24-gv51-decision-durability-points-left.md
supersedes: none
---

**What.** The final review's non-blocking points. (1) `readParts` merges each scope into the accumulated list: O(scopes x rows) copies a build. (2) `//// From card GV10` in principal.ts's header. (3) Card step 3 overclaims: a cut-back is refused per shell, and rows written outside appendEvent clear every shell only when this handle's append finds them. (4) With the carry on, a shell keeps erased items' ids, owner, class and status, no content, until its asker resolves or is evicted. (5) Slices show whether another member of a shared scope resolved since the epoch moved, never hidden items. (6) Only `items`, not `columns`, counts against the row bound.

**Why.** Recorded for a later card.

**Result.** None blocks.

**Consequence.** The round's next follow-up card: one k-way merge, two slashes, step 3 reworded, (4) stated beside the carry limits, (5) named beside GV8's epoch bit, and GV6's durability and observability points.
