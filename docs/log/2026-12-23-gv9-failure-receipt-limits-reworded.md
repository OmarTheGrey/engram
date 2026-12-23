---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - research/results/h3-erasure-receipt.json
  - docs/log/2026-12-23-gv9-change-review2-fixes.md
  - docs/log/2026-12-23-gv9-change-review3-fixes.md
supersedes: none
---

**What.** Rounds 2 and 3 reworded three lines of the receipt's `cannot_prove` (the redaction line, the shred line, a sealing store's copies line). The verifier rebuilds that list and compares it, so every receipt issued before verified invalid at `record`, and the MANIFEST row `h3-erasure-receipt.json` no longer reproduced (its envelope grew 56 bytes).

**Why.** Two false claims: review2's "the strings appear in no golden or results file" ignored receipts already issued, and review3's "a verifier copies the receipt's limits" read the display path, not the comparison. A text search missed the line inside the envelope's base64.

**Result.** Found by the fourth review. The three lines are restored byte for byte; the label has a limit of its own, added only when the offboarding erased a labelled item. The row reproduces sha256 1c595a12.

**Consequence.** A limit's words bind every issued receipt; a new limit is conditional, never a rewording.
