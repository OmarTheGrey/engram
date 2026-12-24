---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/test/property/snapshot.test.ts
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** The independent review found that a cut copied the live projection into its snapshot without checking it against the events. Its probe, rerun here as the property's new phase: a grant to Lee planted by hand in Dana's item (body and `item_grants`), a read, a rollup. The snapshot held the grant; `rebuild()`, the open and `engram_log_rebuild` put it back, and Lee read Dana's item. Only `--full` repaired it.

**Why.** The chain commits to a snapshot's bytes, not to their agreeing with the events, and the property never edited the projection before a cut.

**Result.** Red: the new phase failed (a snapshot saved over a planted scope), and with that assertion off, Lee read the item after `rebuild()`. Fixed by the cut's check (the decision entry).

**Consequence.** A snapshot is now only as trusted as the cut's comparison; ADR 0038's amendment, the module comment and the skill say so.
