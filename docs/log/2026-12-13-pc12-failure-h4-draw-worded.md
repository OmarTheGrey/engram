---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - docs/log/2026-12-13-pc12-finding-h4-draw-restricted-by-kind.md
supersedes: none
---
**What.** The card called H4's draw its own seeded stream in ADR 0054's amendment, the evaluation plan and a finding entry; the design script builds it as H1's order restricted to H4's checkpoint kinds.

**Why.** The wording was inferred from the overlap of the two prefixes, not read from the script.

**Result.** Reworded in all three, the entry superseded by a new one.

**Consequence.** The overlap and the counts were right and stand.
