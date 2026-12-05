---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW20.md
  - docs/tasks/twin-plan.md
  - docs/decisions/0065-the-employee-twin-reopened.md
  - packages/core/src/schema.ts
supersedes: none
---

**What.** Card TW20's step 5 (added on 2026-12-05 with ADR 0065) says the `purposes` block may name, for each purpose, the highest of WeClone's four sensitivity levels it reaches. The levels are `public`, `normal`, `private` and `sensitive`. The plan's follow-up table, section 6 of `docs/tasks/twin-plan.md`, says TW39 takes "nothing". The two contradict each other.

**Why.** The review of 2026-12-05 found that the shape lacked the field. Without it, TW20 would need a second schema pull request.

**Result.** The block now has `reach`: a list of `{purpose, level}`, with the levels as the enum `SensitivityLevel`. This pass did not edit the plan or any other card's file.

**Consequence.** The plan's row for TW39 should read: "`purposes.reach`, WeClone's four levels per purpose for TW20's step 5 (ADR 0065), added in TW39's review fix pass; wave 6's one policy option (TW47's) arrives after it on its model".
