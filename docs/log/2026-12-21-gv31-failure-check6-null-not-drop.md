---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/retention.ts
  - packages/core/src/policy/retention.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---

**What.** The fifth pass answered a withheld victim's id null, but kept its entry and event. So the number of evictions, the timeline's length and the audit counts still showed that a withheld item had existed. The `kept` declaration claimed more than the kit checked. The retention reason also counted retired withheld items when deciding whether to stay quiet.

**Why.** I treated a withheld victim's id as the leak, when the leak was its entry.

**Result.** Such entries are now dropped, not nulled, from the write answer, the timeline, a sweep's events and lists, and the audit counts. The reason's quiet test looks only at active items. A new kit variant, `withheld-victim`, shows that for the asker, the world with the withheld victim equals the world without it.

**Consequence.** Hiding an id is not enough. Its entry and its count must go too.
