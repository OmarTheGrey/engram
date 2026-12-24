---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/explain-absent.ts
supersedes: none
---

**What.** Card GV52's rows 34 and 37, closed. The fetch orders live items first: active, within their own ttl and validity in SQL, a rule's ttl judged from the row and the fetch refilled past it, a grant's class for items the plane matches. valid_from sorts by a key (the second, then the fraction without trailing zeros) on both backends, no migration. `complete` reports the fetch's cut. `explainAbsent` with `guard` runs the guard's decision under the lock, unrecorded, naming fetch-cut and cap-cut.

**Why.** The lead's words of 2026-12-23: "innovate and enhance previous parts you may come across". A computed key changes no stored row; running the guard's own decision makes the why-not exact.

**Result.** text-index.test.ts and explain-absent-guard.test.ts pass on both backends; the GUARD_PATH plans stay seeks.

**Consequence.** Row 38's term#<n> printing stays with its card.
