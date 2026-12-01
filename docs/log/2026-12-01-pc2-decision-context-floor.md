---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/results/h1-cost.json
  - research/results/h2-longmemeval-cost.json
supersedes: none
---

**What.** A free endpoint's context must be at least 65,926 tokens: the largest high estimate of a session's input, summed over its calls (61,829.067, LongMemEval C5 medium), rounded up, plus h1-cost's high reasoning budget per answer call (4,096).

**Why.** The card asks for the longest prompt from the `COUNT=1` and `DRY=1` counts, but those are totals and means, not a per-prompt maximum. A session's summed input bounds any one call of the mean session; no committed number bounds the single longest prompt.

**Result.** The script recomputes the floor from the two cost rows and refuses a config that disagrees. Every free model passing the other criteria lists at least 256,000 tokens, so the floor excluded none.

**Consequence.** If a pilot's longest prompt exceeds it, the floor moves with a new cost row.
