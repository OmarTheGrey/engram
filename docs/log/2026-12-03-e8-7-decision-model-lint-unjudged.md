---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/lint.ts
  - docs/decisions/0055-lint-findings-as-a-projection.md
  - packages/core/test/unit/plane/findings-review.test.ts
supersedes: none
---

**What.** A run record names a model lint only when every unit it sent was judged (a pass or a flag); a refused, malformed or ungrounded reply keeps that lint's earlier findings open.

**Why.** Verification finding V-3: the record named a model lint whenever a lint model ran, so a refusal on a unit cleared its earlier finding though nothing was judged. Keeping it open was a one-line change, so it was kept open rather than stated as a limit.

**Result.** The test flags a contradiction, then answers `not json`: the record names no lint and the finding stays open; a judged pass then clears it. Cost: one unjudged unit keeps every earlier finding of that lint over the scope open until a fully judged run.

**Consequence.** ADR 0055 decision 2.
