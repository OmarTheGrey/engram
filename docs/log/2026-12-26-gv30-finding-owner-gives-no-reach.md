---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/evaluate.ts
  - packages/core/src/policy/clearance.ts
  - docs/glossary.md
  - docs/features.md
  - README.md
supersedes: none
---

**What.** The review's B3. The glossary said a person reaches an item "as its owner", and the feature list that a person always reads their own items. Neither is so.

**Why.** Two rules were run together. `evaluateRead` admits by the scope or a live grant alone; the clearance check, and only it, exempts the owner.

**Result.** Alice, who owns an item in `team:payments`, reads it with that membership and not without it. The three documents, the ledger and crosswalk row C56 now say that clearance never keeps an owner from their own item and that the owner still needs the scope or a grant.

**Consequence.** An operator can keep an owner from an item by leaving them out of its scope, which the panel answers now say.
