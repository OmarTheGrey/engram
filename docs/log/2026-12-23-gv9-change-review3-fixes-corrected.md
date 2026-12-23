---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane/offboard.ts
  - packages/adapters/src/sealing.ts
  - packages/core/test/unit/crypto/store-label.test.ts
  - packages/adapters/test/letta/sealed.test.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: docs/log/2026-12-23-gv9-change-review3-fixes.md
---

**What.** The third review's blocking defect, tests first: core's `sealForStore` and `openFromStore` seal and open a labelled item's label with its content in the files, Letta and Mem0 stores, with six core unit tests (round trip, a procedure, a moved record, a label typed in clear, a shredded key). The offboarding report's history and shred lines say what stays in clear. ADR 0051, ADR 0002, consistency.md E15 and the wrapper headers match.

**Why.** The independent review of 2026-12-23, round 3. This entry corrects the earlier one, which also reworded two receipt limits and claimed a verifier copies them: it rebuilds and compares them, so earlier receipts failed and `h3-erasure-receipt.json` moved (`docs/log/2026-12-23-gv9-failure-receipt-limits-reworded.md`).

**Result.** Pilot-run code edited: none. Registered bytes: no preset decision changes; an unlabelled store record is unchanged. The receipt lines were restored by the fourth review.

**Consequence.** Ready for merge after the fourth review.
