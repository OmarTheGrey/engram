---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - docs/tasks/H5P.md
supersedes: none
---

**What.** H5 is sized on card H5P's proposed values as drafted and card PC9's airline-only proposal, marked conditional, and given no transfer.

**Why.** The orchestrator's instruction: size H5 as the card says, conditional, since H5P is not approved; its user simulator also has no ratio, so the cap would refuse it.

**Result.** At one seed its minimum is 20 test tasks under three conditions, 15 training sessions, 15 replay sessions without a candidate, 100 with one (20 candidates, 5 tasks each) and 15 induction calls: 87.77 dollars high, 6.85 low. Its share is 25, so it is refused, its 20 task ids committed in seeded order.

**Consequence.** A question to the lead (`docs/log/2026-12-01-pc3-finding-h5-not-affordable.md`).
