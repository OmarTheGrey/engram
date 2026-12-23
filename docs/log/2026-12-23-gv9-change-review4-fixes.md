---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/db/migrate.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/core/test/db/schema-v2.test.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/decisions/0002-schema-and-generated-contracts.md
  - research/results/h3-erasure-receipt.json
supersedes: none
---

**What.** The fourth review's blocking defect, tests first: the receipt's three earlier limit lines restored byte for byte, and a limit naming the label added only when the offboarding erased a labelled item (`labelledErased`). ADR 0051 (decision 2 of card E9.14's amendment, item 3 of card ERASE-RES's, the GV9 amendment), ADR 0002 and consistency.md E15 match. Rebased on origin/post-dogfood f95960d08: card GV4 took migration 15, so GV9's is 16 (three conflicts resolved, keeping both sides).

**Why.** The independent review of 2026-12-23, round 4.

**Result.** Pilot-run code edited: none. Registered bytes: `erasure_receipt.py` reproduces `h3-erasure-receipt.json` at sha256 1c595a12; no preset decision changes.

**Consequence.** The erasure-residue rows and their pin wait for the merge step.
