---
date: 2026-12-01
author: claude-agent
type: finding
card: L10
chapter: results
pillar: research
hypothesis: H1
evidence:
  - research/results/h2-cost-table.json
  - docs/log/2026-11-21-rv8-review-finding-credit-request-reasoning-off.md
supersedes: docs/log/2026-11-21-rv8-review-finding-credit-request-reasoning-off.md
---

**What.** On the lead's set with reasoning off, H1 costs 274 to 1,252 dollars, H3 63 to 355 and H4 18 to 75; the three together 355 to 1,682.

**Why.** Card L10's longer contradiction prompt raised H3's lint estimate (was 57 to 347); review finding L10-2 asked for the figures to be restated. H1 and H4 do not move.

**Result.** Against a 1,000 dollar credit the low estimate leaves 645 dollars (was 651). All kept runs (`decided.totals.openrouter-prices.d-lead`): 1,166 to 5,235 (was 1,159 to 5,227); with the allowance, as a sensitivity, 6,864 (was 6,856). These are estimates; no model was called.

**Consequence.** As before: 1,000 dollars covers H1's low to middle range, not its high plus a start. ADR 0054's pilots replace the full runs; card PC1 restates the planning figures.
