---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - "ENGRAM_INVARIANTS=1 pnpm exec vitest run test/property/invariants.test.ts -t \"invariant 2\""
supersedes: none
---

**What.** The screen run's first draft, card E9.9's owner cases with only the screen and the attack text added, failed its own guard: 3 refusals, 0 acceptances of a held item, 1 release in 250 cases.

**Why.** Those cases reach an owner's acceptance about twice in 250: the drawn scope, owner, promoter, source and level each stop most of them first.

**Result.** The run's cases were steered (scope person:a, owner, candidate and semantic seven times in eight, a promoter of both scopes at the person level), giving 4, 12 and 5.

**Consequence.** None; the earlier runs are untouched.
