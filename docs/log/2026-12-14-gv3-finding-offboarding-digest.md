---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/residue.ts
  - packages/core/test/unit/residue.test.ts
supersedes: none
---

**What.** Card GV3 asks that an offboarding's redaction rewrite the keyed digest in the report's transaction. The code already does what that needs without a change to `offboard.ts`: the erase events, appended in the redaction's transaction, remove each erased item's row, its digest and its grant rows (`project`). No other row holds an erased item's digest unless a surviving item holds the same content, which is that item's own (the residue scan's surviving hash).

**Why.** Recorded so a reader of the card does not look for a rewrite step.

**Result.** The residue scan now searches the four side tables in the projection's tier and reads surviving items by the scope column; a new test shows the erased item's digest and grants gone and no needle in the side tables, under the twin profile, on both backends.

**Consequence.** The residue check's searched counts per tier grow by the side tables' rows.
