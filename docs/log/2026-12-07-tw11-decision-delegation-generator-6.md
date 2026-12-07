---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW11
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: docs/log/2026-12-06-tw11-decision-delegation-generator-4.md
---

**What.** Card TW11's generator of card TW5's delegation invariant is generator 6, not 4: generator 2's operations and, one in five, a withhold of an item or a facet, a pause, a release or a resume, by anyone generator 2's governance acts name.

**Why.** Cards TW12 and TW8 merged first with generators 4 (a facet grant) and 5 (a confirmation); generators 2 to 5 stay as main ran them, so their pinned counts hold.

**Result.** The judge, the route-table calls of `/withholds`, `/withhold/release` and `/resume` with both keys, and the vacuity check (a release that skips the owner check is caught) are as the superseded entry describes; the vacuity list now names six broken planes. `make test-invariants` passes on the rebased tree.

**Consequence.** None.
