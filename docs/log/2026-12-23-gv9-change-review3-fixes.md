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
  - packages/core/src/receipt.ts
  - packages/adapters/src/sealing.ts
  - packages/core/test/unit/crypto/store-label.test.ts
  - packages/adapters/test/letta/sealed.test.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The third review's blocking defect, tests first: core's `sealForStore` and `openFromStore` seal and open a labelled item's label with its content in the files, Letta and Mem0 stores. Six core unit tests cover the round trip, a procedure, a moved record, a label typed in clear and a shredded key. The offboarding report's history and shred lines, the receipt's store line and its redaction line (now naming the redacted parts) say what stays in clear. ADR 0051, ADR 0002, consistency.md E15, and the wrapper and `sealed.ts` headers match.

**Why.** The independent review of 2026-12-23, round 3.

**Result.** Pilot-run code edited: none. Registered bytes: no preset decision changes; an unlabelled store record is unchanged, so the erasure-residue rows' stores do not move; the changed strings appear in no golden or results file, and a verifier copies the receipt's limits rather than recomputing them.

**Consequence.** Ready for merge.
