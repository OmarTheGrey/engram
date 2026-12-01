---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: research
hypothesis: H3
evidence:
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/decisions/0008-two-tier-lints.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0054 gains an amendment item (AM9) naming ADR 0008's items 47 and 58: H3's live run over all 500 questions and the 0.05 fallback rule describe the confirmatory H3, which is not run.

**Why.** Pair N6: ADR 0054 decision 1 runs no confirmatory test, and ADR 0008 did not say its run and rule are the unexecuted design.

**Result.** H3's pilot (card PC8) lints a seeded draw at seed 1 and has no primary test (decision 4).

**Consequence.** Nothing new is decided: the lead's answer of 2026-11-29 settled it.
