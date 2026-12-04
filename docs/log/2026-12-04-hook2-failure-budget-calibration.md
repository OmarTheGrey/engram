---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/src/no-bypass/paths.ts
supersedes: none
---

**What.** The first work budget, 3,000,000 units, let a 7,000-word command from 32 folders run 79 s before it was allowed.

**Why.** Each unique path cost an existence check per missing folder level; units were far dearer than assumed.

**Result.** Existence and real paths cached by folder (6.3 s for the same command), and the budget set from the measured unit cost to 800,000.

**Consequence.** The budget is measured, not guessed, in its comment and the ADR.
