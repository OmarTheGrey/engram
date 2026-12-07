---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/read-within.test.ts
supersedes: none
---

**What.** `ReadWithin.admitted`, absent everywhere but the twin's ask: a narrowed read drops every candidate the read filter does not admit before counting, in a readable scope too, and its reason ends `and admitted`. ADR 0047 amended.

**Why.** The card's first risk asked that the ask's read event not differ between an expired grant and no such person. Card TW6's narrowing already dropped grant-reached items the filter refuses, but still counted a co-member's retired or not yet valid item in a shared scope against the person. It told the asker nothing the scope's timeline does not, yet dropping it makes the refusal equal in every case and the reason a function of the answer alone.

**Result.** `returned N of N candidates; 0 filtered` on every ask; the property checks it. The by-id rule alone was the alternative.

**Consequence.** A plain read, a by-id read and the profile's read are unchanged.
