---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-01-pc3-decision-cumulative-caps.md
  - docs/log/2026-12-01-pc3-decision-h4-m1-from-h1-rows.md
supersedes: none
---

**What.** The first design had two errors a review caught: H3 and H5, about 92 of the 249.42 dollars, run outside the cap while the claim said the cap bounds the spend, and H4's M1 column was costed at zero with a config that could not replay H1's sessions.

**Why.** The design read the runner's cap as covering every pilot, and took a config's `cassettes` field as the folder a live run records into, which it is not.

**Result.** Both were fixed (the two decisions in evidence), and tests now hold each.

**Consequence.** None beyond the fixes.
