---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: distill
hypothesis: none
evidence:
  - docs/decisions/0050-drift-revalidates-on-environment-change.md
  - docs/decisions/0026-promotion-corroboration-and-review.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0050 gains an amendment (AM8) naming ADR 0026's rejected alternative, which says a smoothed reliability score lands with drift detection: it did not, and stays later work.

**Why.** Pair D7: drift detection landed with card D4 without the score (ADR 0050 decision 3), and ADR 0050 named only ADR 0011's smoothed rate.

**Result.** ADR 0026's placement (on the item, by a schema change) stands as the target; k of n stays the admission rule.

**Consequence.** Nothing new is decided.
