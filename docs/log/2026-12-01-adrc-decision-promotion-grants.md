---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - docs/decisions/0026-promotion-corroboration-and-review.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0034 gains an amendment (AM1) naming ADR 0026's card E2.5 sentence that a new version keeps the source's grants, and says ADR 0034 holds: a non-owner's promotion carries no grants, an owner's keeps them.

**Why.** The two read literally cannot both hold (pair G5), and ADR 0034 did not name ADR 0026's sentence.

**Result.** Settled already by item 35, the lead's answer accepted with ADR 0034 on 2026-11-25, and card RV7 (item 39); the code does it (`packages/core/src/policy/promotion.ts`).

**Consequence.** ADR 0026's sentence reads for the owner's promotion only. Nothing new is decided.
