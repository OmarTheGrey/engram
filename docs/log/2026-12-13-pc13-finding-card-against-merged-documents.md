---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC13.md
  - docs/research/team-memory-bench.md
  - docs/research/team-memory-audit.md
  - docs/decisions/0073-the-govern-plan-revised-after-review.md
supersedes: none
---

**What.** Where the card, written first, and the merged documents differ, the merged documents win.

**Why.** The card predates #316 and #319 to #326.

**Result.** The differences: cards PC11 and PC12 are merged; H4's one-seed power was already re-derived (0.600 at 0.05), so H4 enters Holm with p = 1 and nothing is rerun; the benchmark's splits are development and test, with two cluster units; the demonstration has six arms (arm F, level alone); card PC12 left the arms' interim runs to this card; harness cards exist for GV12, GV14, GV46 and GV47; ADR 0073 says the benchmark's audit is 200 items by two members, while the merged kit draws 192 facts (8 for each of 24 rules) for three readers, the lead's model-proposed; the recount needs its own script, since card PC11's design must not move.

**Consequence.** The card's text is brought into line in its first commit.
