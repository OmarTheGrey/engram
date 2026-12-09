---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** Card TW34 and card TW19 each took migration id 11 on their own branches.

**Why.** Both branched before either merged, and the round's addendum named 11 as the next free id.

**Result.** Resolved by the orchestrating session: TW34 keeps 11, since its PR merges first; the builders of TW19 and TW62 take the next id at their final rebase. After merging `origin/post-dogfood`, `migrate.ts` holds ids 1 to 11 with TW34's as 11, and no other card on the base uses it.

**Consequence.** A card that adds a migration renumbers at its final rebase, as the brief says.
