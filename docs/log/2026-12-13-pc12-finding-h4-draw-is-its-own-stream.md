---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC12
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-h4-gemma-4-31b.json
  - research/configs/pilot-h1-gatemem.json
  - research/results/h1-pilot-design.json
  - research/configs/interim/manifest.json
supersedes: none
---

**What.** H4's items are drawn within H1's checkpoints by their own seeded stream, not as a prefix of H1's order: 67 of H4's first 100 are among H1's first 100, and the last of them sits at position 148 of H1's order.

**Why.** The draft said Gemma 4 31B's H4 column is H1's C5 rows, and ADR 0054's amendment by card PC11 says H4's sample is a prefix of H1's order. Both read as if the draws coincided.

**Result.** Gemma 4 31B's interim column runs H4's first 100 under C5, replaying the 67 sessions it shares with H1's interim run from that run's cassettes (same model, judge, item, condition and seed, so the same keys): 33 new sessions. ADR 0054's PC12 amendment states the draw as it is.

**Consequence.** H4's interim run has four columns, 400 sessions, 333 new.
