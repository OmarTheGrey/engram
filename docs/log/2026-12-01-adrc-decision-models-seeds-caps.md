---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/decisions/0016-statistics.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0054 gains an amendment item (AM11) naming ADR 0016's three models from three providers, three seeds and item 3's per-run ceilings: they are the confirmatory design's.

**Why.** Pair X6: ADR 0054 said it amends ADR 0016 only for Holm, yet its decisions 5 and 6 set other models and a cumulative cap, and the pilots run at seed 1.

**Result.** The pilots use decision 5's models, each pilot paragraph's seeds, and the caps card X22 enforces.

**Consequence.** Nothing new is decided: the lead's answers of 2026-11-29 settled it.
