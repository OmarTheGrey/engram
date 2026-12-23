---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/analysis/instruction_arm.py
  - research/scripts/instruction_arm.py
  - research/configs/instruction-arm.json
  - research/analysis/freeze.py
supersedes: none
---

**What.** Two choices, both listed in the table's `unregistered_choices`. First, E1's registered baselines go in T3 itself as `baselines_on_m1`: M1's C2 rate (preset none) and C3 rate, each by the registered rate interval, on H1's items and on E1's, with the rule scorer beside the judge, labelled descriptive. This is the review's recommendation, not a pointer to H1's table. Second, H1's figures on H1's items, without interim, leave out H1's own GateMem interim items, which the config names in `h1_interim_items_from`. When those items are not named, the figures are not given.

**Why.** H1's table reports C2 and C3 against C5 on H1's items, not on E1's 300, so a pointer would not give the baseline beside T3's M1 column. Leaving out the wrong set would break "as H1 reports it".

**Result.** Planted tests cover both.

**Consequence.** Both land before the `prereg-interim` tag.
