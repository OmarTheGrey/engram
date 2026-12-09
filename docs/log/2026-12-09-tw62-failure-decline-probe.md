---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/ask-owner.test.ts
supersedes: none
---

**What.** The first test written for finding B's second free-text field, a decline whose reply copies card TW62's clause, passed on the unfixed plane.

**Why.** A decline's reason ends with fixed words after the reply, so the copy was never at the end and `clauseIn` never read it.

**Result.** The test now checks that no text shaped like the clause is left anywhere in the reason, and that inside a minted key's request exactly one is, the key's; it failed on the unfixed plane, then passed.

**Consequence.** A free-text field is tested wherever it lands, not only at the end.
