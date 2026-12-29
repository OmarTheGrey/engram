---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** Anyone who may promote an item can close a request in a scope they cannot read, by naming its item as the source of theirs.

**Why.** The queue closes a request at an allowed promotion of any item whose lineage starts at the request's (ADR 0053, decision 3). It means the new version a promotion makes. A writer sets the lineage of their own item, and nothing asks whether they may see what it names.

**Result.** The request shows as approved or denied while its item still waits. No item becomes active by it, and a promotion of the waiting item is decided as before. It is older than this card, which keeps every answer as it was.

**Consequence.** For a card of its own, GV73. Not changed here.
