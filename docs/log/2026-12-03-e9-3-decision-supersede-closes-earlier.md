---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/knowledge.ts
  - packages/core/src/supersede.ts
supersedes: none
---

**What.** Superseding a conflict writes only the earlier side's close (card L6's `closedVersion`, valid_to at the later item's valid_from) in a write-queue slot, judged at the resolver's own source with the item's provenance kept; the later item is not rewritten.

**Why.** ADR 0005: a newer fact ends an older one, never erases it. Rewriting the later item's lineage too would, under the Knowledge profile, hold it for review as well, leaving neither side readable.

**Result.** One event per resolve; a stale finding or side is one deny under `engram/finding/stale`; a conflict L6 does not close, or with a side the resolver is not shown, is refused before the log is touched.

**Consequence.** Card E8.7's retire of the later item is the other offered resolution.
