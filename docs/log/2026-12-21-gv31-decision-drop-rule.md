---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** Following the coordinator's decisions:
- When an evicted or expired item is withheld from the viewer, its entry and event are dropped for that viewer on the write answer, the timeline, a sweep and the audit counts. The log keeps them. This holds even if the withhold was set after the eviction.
- The `kept` declaration of `retention[].item_id` is narrowed to victims the asker may read, and its reason now says so.
- The audit export's viewer filter is the timeline's, through one predicate.

**Why.** A dropped entry leaves nothing to count. A nulled one leaves its count.

**Result.** For the asker, a world with a withheld victim equals one without it. The asker's own refused acts that name an id stay, so the id is still not an oracle.

**Consequence.** The audit now counts moves out of a scope as the timeline shows them.
