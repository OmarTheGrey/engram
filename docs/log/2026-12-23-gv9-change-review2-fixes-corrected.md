---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/receipt.ts
  - packages/core/test/db/schema-v2.test.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/decisions/consistency.md
supersedes: docs/log/2026-12-23-gv9-change-review2-fixes.md
---

**What.** The second review's two blocking defects, test first: under shred the offboarding report names the label as not sealed (a test on both backends); ADR 0038 gains its GV9 amendment and a pointer in decision 2, ADR 0051 and ADR 0002 state the shred limit, and the architecture document, the chain.ts and redact.ts headers and consistency.md (L14, E15, the 0038 line) match the code. Rebased on origin/post-dogfood 351738f67, no conflict.

**Why.** The independent review of 2026-12-23, round 2. This entry corrects the earlier one, which also reworded the receipt's shred limit and said its strings bound nothing: the verifier rebuilds that list, so every shred receipt issued before would have failed (`docs/log/2026-12-23-gv9-failure-receipt-limits-reworded.md`).

**Result.** Pilot-run code edited: none beyond report strings. Registered bytes: no preset decision changes. The receipt line was restored by the fourth review.

**Consequence.** Ready for merge after the fourth review.
