---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.17
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/unit/dogfood-knowledge.test.ts
supersedes: none
---

**What.** The oracle gains `landingProblem`, an addition at the end of the lead-owned file, rather than calling `writeForbidden` or `promotionPermitted` from the report. It judges source isolation, the scope's allowed sources and forbidden classes on any landing that changes scope, class or recorded kind, and review: a write never lands active in a review scope, an update only keeps an active item active, and a promotion lands only by a reviewer (ADR 0049's owner acceptance, or a member of the target who neither owns nor wrote any version of the item).

**Why.** The log records an actor's id, not its source or the replay a procedural promotion presents, so the two existing readings would refuse lawful events; a narrower necessary condition gives no false violation.

**Result.** No invariant reads it; `make test-invariants` is unchanged. Second review needed.

**Consequence.** Duplicates, evidence and approval routes stay with the invariants.
