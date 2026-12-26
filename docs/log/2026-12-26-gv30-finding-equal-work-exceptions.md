---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timing-parity.test.ts
  - docs/features.md
  - research/configs/claims.json
supersedes: none
---

**What.** The review's B2. The README and the feature list said equal work has three exceptions. The ledger listed five, and the header of the property's test states more.

**Why.** The list was copied from one status line, not from the test that states it.

**Result.** No document gives a count now. `docs/features.md` lists each exception, and the ledger's limits gained the ones it lacked: the bit that says whether the log ever held a withhold or a pause, a guard over another retriever's ids, a read by a hidden id, and what a withhold's own rows cost.

**Consequence.** Card GV26's assurance case takes the list from the test's header.
