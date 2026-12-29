---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/helpers/approvals-before/approvals.ts
  - packages/core/test/helpers/approvals-before/promote.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** `memory_promote` read the event log 102 times. A list of approvals read it once, then four times for each of twelve requests its reader could decide. The tool asks that list when it plans and when it acts, and the promotion adds four.

**Why.** Each question about an item (who confirmed it, who wrote it, whether its version was refused) was a scan of its own, and nothing shared the answer.

**Result.** Read from the code and the early profile's counts, on a busy machine. An approval of an item out of the actor's reach also cost four readings where an id never held cost none, so its time told that the item exists.

**Consequence.** ADR 0078: an item's requests are read from its own events.
