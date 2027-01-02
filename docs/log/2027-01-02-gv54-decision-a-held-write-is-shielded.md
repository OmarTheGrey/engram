---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0040-trust-floors.md
  - packages/core/src/policy/trust.ts
  - packages/core/test/property/ceiling.test.ts
supersedes: none
---

**What.** Under `trust.protect_trusted`, a less trusted source may no longer rewrite or retire an item held for review.

**Why.** What a reviewer reads should be what the person wrote. The rewrite was held too, so nothing landed unseen, but the person's words had left the queue.

**Result.** The write is refused as one over an active item is. The owner as user, and a source as trusted, may still rewrite. The ceiling's comparison of two policies holds with no exception. The oracle judges held items too.

**Consequence.** Decisions move only where the option is on, as in `medium-trust`. The registered presets do not have it. ADR 0040 is amended.
