---
date: 2026-12-13
author: claude-agent
type: change
card: PC11
chapter: design
pillar: research
hypothesis: H4
evidence:
  - docs/research/preregistration.md
  - research/configs/claims.json
  - docs/tasks/PC6.md
supersedes: none
---

**What.** Two sentences of the pre-registration (the Reproduction paragraph and the Hypotheses preamble), its line 5 and version row, the H4 table row and heading, card PC6's note and the claims ledger's intro and H4 wording still counted H4 among the registered tests at one seed, or called its power not computed.

**Why.** The final review: they contradicted H4's amendment, which reports H4 as an estimate with `"decides": false`, entering Holm with p = 1.

**Result.** Each now says H4 runs at one seed as an estimate that decides nothing, its power short (0.600 at a violation rate of 0.05, `research/results/h4-power-one-seed.json`); the ledger is regenerated.

**Consequence.** None for the figures.
