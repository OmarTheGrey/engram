---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/findings.ts
  - packages/core/test/unit/plane/findings-review.test.ts
supersedes: none
---

**What.** A resolve is decided in its own write-queue slot (`plannedWrite`): the projection is read again there, and a finding closed, or an item whose head is no longer the version the lint read, is one deny under `engram/finding/stale`, nothing written.

**Why.** Review finding E8.7-3: a version built before a queued write landed overwrote that write, both allowed (a lost update), which ADR 0053 decision 5 guards against for approvals.

**Result.** The race test queues omar's edit, then ada's resolve: the edit stands, the resolve is the stale deny and its finding stays as the edit left it. Removing the check fails that test.

**Consequence.** ADR XXXX decision 4.
