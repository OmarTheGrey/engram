---
date: 2026-12-01
author: claude-agent
type: finding
card: X22
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** The pre-registration's pre-tag condition 7 and its Models section say the ratios come from "the ratios `research/tests/test_run_limits.py` records"; since this card the test reads them from `research/configs/spend-ratios.json`, the same numbers.

**Why.** Step 2 of the card moved the ratios to one data file both the runner and the test read; registered text is not edited by an implementation card.

**Result.** The values are unchanged and still checked against the pre-registration's lines by `test_the_list_to_catalogue_ratio_is_recorded_and_registered`.

**Consequence.** Card PC1, which rewrites the pre-registration, can point condition 7 and the Models section at the data file and name the cap of 250 billed dollars and its exit code.
