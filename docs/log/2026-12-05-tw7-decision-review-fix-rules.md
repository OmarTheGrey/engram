---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW7
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/src/plane/promote.ts
  - docs/decisions/0005-bi-temporal-validity.md
supersedes: none
---

**What.** The rules the review fix pass adds, decided by the orchestrating session: a candidate that would not merely append to its slot cannot be accepted by its owner (`engram/twin/slot/accept-update`); the person's write retires the slot's pending proposals it answers; no fact but the person's own may start in the future; the person's write ends every fact of a single-valued slot that is not her own confirmed statement, closed when it started before and retired otherwise; the slot's owner of an import actor is the person it imports for.

**Why.** Each closes a path the review found to two open values, or to a slot the person could not write.

**Result.** Tested in `slots-review.test.ts` and the MCP and CLI tests. An ended or answered item keeps its provenance kind and actor (`keptAs`), so retiring a guess never relabels it.

**Consequence.** ADR 0005's and ADR 0063's amendments rewritten.
