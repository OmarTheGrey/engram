---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: PC20
chapter: design
pillar: research
hypothesis: H2
evidence:
  - docs/research/preregistration.md
  - research/analysis/h2.py
  - research/tests/test_h2_coprimary.py
supersedes: docs/log/2026-12-21-pc18-decision-no-verdict-awaits-the-lead.md
---

**What.** Card PC18's reading is registered as H2's rule: a session whose judge gave no completeness verdict leaves U and stays in the answer rate (its `action_ok` is the rule's); a refused or capped session leaves both outcomes.

**Why.** The lead approved it with the other corrections on 2026-12-24: "i approve all pre registration changes, run all the cards needed for gate C and use any spare agent slots for more code cards that can be done, report back when all 8 are done and tell me what's next afterwards". No interim or paid data has been seen, so it is a correction, not a deviation.

**Result.** H2's table lists it under `registered_readings` with where it is registered and a phrase of the registered paragraph that `research/tests/test_prereg.py` finds there; it left `unregistered_choices`, so no choice is both. The exclusions are unchanged.

**Consequence.** Nothing about this rule waits for the lead.
