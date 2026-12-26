---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/configs/gateway-ttft.json
  - research/tests/test_prereg.py
  - docs/research/preregistration.md
supersedes: none
---

**What.** `test_every_govern_config_that_writes_a_result_is_registered_or_proposed` fails on the merged branch: card GV36's `gateway-ttft.json` names a results file that the pre-registration neither registers nor proposes.

**Why.** The rule is card GV29's. Card GV36 was merged with its whole pytest run still owed, so the test was first seen failing here.

**Result.** It fails in the same way on post-dogfood at 30f93f7c3 without card GV30, whose other 482 cases pass. No figure is affected: the bench has never been run for a result. Neither the test nor the config was changed to make it pass.

**Consequence.** The lead decides: a proposal beside P9 to P12 for the gateway's time to the first word, as card GV29 wrote for the others, or no results file for it. No card of this round may edit that document.
