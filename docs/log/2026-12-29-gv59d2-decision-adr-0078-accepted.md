---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0078-the-approval-queue-by-index.md
supersedes: none
---

**What.** The orchestrating session accepted ADR 0078: a request is read from its item's own events and the promotions that came from it, and the queue stays a projection.

**Why.** The review of the change found no decision that differs, and nobody who can approve what they could not, twice, or on a changed plan. It found two answers wrong, and asked that what is still shown and what is still slow be stated.

**Result.** Both answers are mended. The decision names the two things a reader can still learn from time and the three questions that still take seconds at a million events.

**Consequence.** The index and the table that remove both are a second change, held to this one by test.
