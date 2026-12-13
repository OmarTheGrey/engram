---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: H4
evidence:
  - docs/research/preregistration.md
  - research/results/h4-power.json
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** H1 and H2 on their whole benchmarks and H4 at 761 items run as their registered tests with seeds amended to one; H3 and H5 stay pilots; Muse Glimmer 30B's 300 items sit beside H4's test.

**Why.** The lead's words of 2026-12-13, as the orchestrating session consolidated them.

**Result.** Each hypothesis gains an amendment naming its changed fields; every other field is kept word for word. H4's test covers M1 and five members, 15 pairs. `research/results/h4-power.json` simulated 3 arms and 3 seeds an item, so its stated power does not carry over; it must be rerun, which this card does not do.

**Consequence.** ADR 0054's decisions 1 and 4 are amended for H1, H2 and H4 only.
