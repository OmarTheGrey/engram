---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV65
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/cost.ts
  - scripts/test/no-bypass-cost.test.ts
  - packages/core/test/unit/no-bypass-budget.test.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** A shell check spends one budget of counted steps, charged before each is taken, and refuses what would pass it, as unread.

**Why.** Rewriting some twenty-five patterns could change verdicts. Stating what each may cost, and running it as it is, cannot.

**Result.** Each stated cost is held to the steps a counting matcher takes, and an unmeasured pattern fails the test; it caught two bounds too low and one counter of this card's own. Old and new checks agree on all 101,604 verdicts compared: 14,801 generated commands and 2,133 strings of the hooks' tests and fixtures, under three shells and both kinds of check.

**Consequence.** Honest long commands stay far below it. A clock was not used: it would block on a slow machine what it lets through on a fast one.
