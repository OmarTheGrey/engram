---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** Under `erasure.mode: delete` an ask into the scope of a person already offboarded is accepted, a new candidate in an erased scope that no one will answer, and it expires. Found by card TW16's review.

**Why.** After the report the scope is open again (ADR 0010's open question); shred refuses it, delete does not.

**Result.** Not fixed; recorded beside the oracle finding.

**Consequence.** Card TW28's.
