---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/test/unit/plane/findings-review.test.ts
  - packages/server/test/contract.test.ts
supersedes: docs/log/2026-12-03-e8-7-decision-actions-without-content.md
---

**What.** A resolve's answer shows its item, and each event's item, only where the item rule of visibleEvents (`itemVisibleTo`) admits it for the resolver, then disclosed as every answer is; the listed item uses the same rule.

**Why.** Review finding E8.7-1 (critical): core, not the resolver, supplied the content, so a member resolving an expired-validity finding got the text of an item past its ttl back in the answer.

**Result.** The review's case (ttl ended, add provenance or retire by a non-owner member) answers `item: null`, no `event.item`, no content; the HTTP contract case asserts the same. Mutants removing either rule fail 2 tests each.

**Consequence.** ADR 0055 decision 5.
