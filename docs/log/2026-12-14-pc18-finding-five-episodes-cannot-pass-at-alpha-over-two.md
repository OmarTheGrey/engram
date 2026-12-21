---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: PC18
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - docs/research/preregistration.md
  - research/analysis/registered.py
  - research/tests/test_analysis.py
supersedes: none
---

**What.** Two registered sentences understate the episodes the randomisation test needs. H1's amendment: "H1 can pass at alpha over three only with at least six such episodes, and at alpha over two only with at least five"; H2's: "with fewer than five such episodes H2 cannot be supported at alpha over two".

**Why.** With m episodes holding a non-zero sum the smallest one-sided p is 2 to the minus m. With five it is 0.03125, above alpha over two (0.025): five episodes cannot pass at alpha over two; six (0.0156) are needed there too. Five suffice at alpha alone.

**Result.** The code computes the floor from m and names every level it cannot reach (`limit`), so the tables are right whatever the sentence says; the test `test_five_episodes_can_reject_at_alpha_alone_and_six_at_alpha_over_three` holds the arithmetic. The registered text is not edited.

**Consequence.** For the orchestrating session to amend: "at least six" in both places.
