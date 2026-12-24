---
date: 2026-12-24
author: claude-orchestrator
type: change
card: PC20
chapter: design
pillar: research
hypothesis: H2
evidence:
  - docs/tasks/PC20.md
  - docs/research/preregistration.md
  - research/analysis/h2.py
  - research/tests/test_prereg.py
  - research/tests/test_h2_coprimary.py
supersedes: none
---

**What.** The pre-registration corrected in four places before the `prereg-interim` tag: H1's and H2's least number of episodes at alpha over two is six, not five; what the tag's hash covers is stated once (every file `make analysis-hash` lists); H2 registers the no-verdict rule ("Card PC20's correction of 2026-12-24 to H2"); a Versions row and the header's line. H2's table names the rule in `registered_readings`, not `unregistered_choices`.

**Why.** Card PC18's finding of 2026-12-14 (2 to the power minus 5, 0.03125, is above 0.025) and its decision of 2026-12-21; the two coverage sentences differed.

**Result.** Tests hold each registered count to `randomisation_limit`, each manifest class to the coverage sentence, and the rule to H2's table. Pilot-run code edited: none. Registered bytes: no MANIFEST row reads H2's table or this text; no number of any table moved.

**Consequence.** The tag waits only on the lead's word to freeze.
