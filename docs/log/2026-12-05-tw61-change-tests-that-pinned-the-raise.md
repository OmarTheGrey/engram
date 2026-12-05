---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/provenance-holds.test.ts
  - packages/core/test/property/stateful.test.ts
  - packages/core/test/counterexamples/trust.test.ts
  - packages/core/test/unit/dogfood-report.test.ts
  - packages/core/test/unit/portable.test.ts
supersedes: none
---

**What.** Five tests that pinned a raise of identical content were updated, each with a comment giving the reason.

**Why.** Each asserted what card TW61 removes: card E2.15's re-save case and the stateful model's E14-F3 case expected `user` and a refusal under `engram/grant/held-untrusted` (now `model`, refused under `engram/write/grant`); GH-38's retire cell expected the writer's kind over the victim's content (now the less trusted of the two); the dogfood report's planted raise was a `watch` count only (now also `violations.provenance`); card TW31's re-save test asserted the export's own lowering clause on the plane's write (now the plane records `model`, and the clause is covered by a planted event as a log written before the card).

**Result.** No assertion was dropped; the five files pass.

**Consequence.** None.
