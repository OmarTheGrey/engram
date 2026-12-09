---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/answer-hold.test.ts
  - packages/server/test/hold.test.ts
supersedes: none
---

**What.** Once an edit's plan named the whole reply, two earlier tests failed with `engram/delegated/stale`: each planned the edit by its `answer` alone and then sent a reply with a citations list. The new core test also asserted, wrongly, that the answer alone names the same plan as a reply with citations.

**Why.** The answer alone now stands for a reply with no lists, and a citations list is part of the reply the plan names.

**Result.** The earlier tests plan with the whole reply; the new assertion compares the answer alone with a reply of that answer and no lists.

**Consequence.** A surface plans an edit with the reply it will send.
