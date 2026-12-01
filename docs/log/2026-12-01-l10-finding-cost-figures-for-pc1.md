---
date: 2026-12-01
author: claude-agent
type: finding
card: L10
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h2-cost-table.json
  - README.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/roadmap.md
supersedes: none
---

**What.** Three documents still quote the cost estimate before card L10: "1,159 to 5,227 dollars" in `README.md` (line 225), ADR 0054's context (line 9) and the roadmap's Models paragraph (line 620).

**Why.** Card L10's longer contradiction prompt raised H3's lint estimate. As decided (`decided.totals.openrouter-prices.d-lead`), the table now gives 1,165.63 to 5,235.28 dollars, ceiling 6,544.10, 348,845 to 660,299 calls, H3 62.91 to 355.15.

**Result.** This card leaves the three alone: card PC1 is rewriting them now, and two branches editing the same lines would conflict. The pre-registration quotes only H1 and H2 figures, which do not move.

**Consequence.** Card PC1 takes the figures from the table when it restates them.
