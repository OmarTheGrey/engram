---
date: 2026-12-01
author: claude-agent
type: decision
card: PC4
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - docs/research/claims.md
  - docs/tasks/PC4.md
supersedes: none
---

**What.** A claim in the ledger is one property of the system or one research question, at the grain of a mechanism, a measurement or a hypothesis, from the READMEs, the architecture and the pre-registration; the compliance crosswalk keeps its finer list and is cited as one row.

**Why.** The card left it open. One claim per sentence would repeat the crosswalk; one per hypothesis would hide the system's evidence. The novelty sentence is split into its five conditions, and its priority stays outside the tiers.

**Result.** 48 claims. A claim's tier equals its weakest evidence's tier, except that a not shown claim may cite what is shown without a model; a behavioural claim is not shown or at pilot size, and at pilot size needs a pilot row. Every MANIFEST row backs a claim.

**Consequence.** A new MANIFEST row needs a claim in the config, as in the register.
