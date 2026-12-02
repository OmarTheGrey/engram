---
date: 2026-12-01
author: claude-agent
type: decision
card: KITSRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/kit/test/kit.test.ts
supersedes: none
---

**What.** The credential check runs at the kit's first call, which awaits it, shared by concurrent first calls; there is no public async `ready()`.

**Why.** The card left open first call or an explicit `ready()`. A `ready()` an adapter may forget to call would leave a path that never checks; at the first call every method is covered, and `createKit` and `engramMemory` stay synchronous, so no adapter signature changes.

**Result.** A kit built and never used makes no request; three concurrent first calls make one `GET /viewer` (`packages/kit/test/kit.test.ts`).

**Consequence.** A bad key surfaces at the first tool call or recall, not at construction. If an adapter later wants to fail at startup, a `ready()` returning the same cached check can be added without changing the rule.
