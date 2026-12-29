---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/request-events.ts
  - packages/core/test/property/approval-reads.test.ts
supersedes: none
---

**What.** A list showed a request as waiting that was closed.

**Why.** An item can be written into another scope under the same version number. Its request stays with the scope it was made in, and what closes it happens in the new scope, whose events the first form of the read left out.

**Result.** Where an item has left the scopes asked about and its request there still waits, that item's events are read whole. The state of that request is its reader's to know.

**Consequence.** What became of an item whose request had already closed is still not read.
