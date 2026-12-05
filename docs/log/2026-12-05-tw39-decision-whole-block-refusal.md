---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW39
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/options.ts
  - docs/log/2026-11-28-e2-14-decision-absent-only.md
  - docs/tasks/TW28.md
supersedes: none
---

**What.** `confirmation`, `purposes` and `offboarding` are refused as whole blocks, an empty one included; `procedures.person_content` is refused by its path. Decided by the orchestrating session under the lead's delegation of 2026-12-03, as the card states it.

**Why.** Card E2.14 let an empty container load because it sets nothing. These three blocks are not containers of unrelated options: an empty `offboarding: {}` already means a thirty-day redirect window and the completing path closed (TW28), an empty `purposes: {}` is a schema error, and `confirmation` holds one switch. `procedures` holds D4's and D5's built options, so only the new path is refused there.

**Result.** Four rows in `NOT_BUILT_YET`; the loader points each refusal at the block's key or the option's key.

**Consequence.** TW8, TW20 and TW28 delete a whole-block row; TW42 deletes a path row.
