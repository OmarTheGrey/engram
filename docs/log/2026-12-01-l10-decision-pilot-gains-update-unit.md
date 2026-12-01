---
date: 2026-12-01
author: claude-agent
type: decision
card: L10
chapter: design
pillar: research
hypothesis: H3
evidence:
  - research/configs/l3-pilot.json
  - fixtures/faults/model/contradiction-update.flag.json
  - research/tests/test_l3_variance.py
  - docs/research/preregistration.md
supersedes: none
---

**What.** The later-update fixture joins the registered L3 pilot (`"items": "all"`): per seed, contradiction units 12 to 13 and labelled flags 2 to 3. Decided before any pilot data, not on any outcome.

**Why.** The card places the case in the pilot's folder, so item 44's rule meets a real model there; listing the four old fixtures in `items` would test it only on scripted models.

**Result.** The input of the item 43 and 58 gate (standard deviation across seeds at most 0.05) changes: a unit the model judges alike at every seed lowers the spread. On the scripted fixture, contradiction precision SD falls from 0.192 to 0.144 and recall SD from 0.289 to 0.192.

**Consequence.** The gate becomes slightly easier to pass. Card PC1 should name this in the pre-registration restatement, and card PC8 report it beside the gate.
