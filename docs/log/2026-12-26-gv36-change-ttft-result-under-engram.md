---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/gateway-ttft.json
  - research/scripts/gateway_ttft.py
  - research/tests/test_prereg.py
supersedes: none
---

**What.** The bench of the gateway's time to the first token writes its result under .engram, no longer to a file in research/results.

**Why.** A Govern config that names a file of research/results must have an entry or a proposal in the pre-registration. This time has neither, and one test failed on the merged branch for it (card GV30 found it).

**Result.** The test passes. The pre-registration is unchanged. The time has not been measured, so no figure moved.

**Consequence.** A committed figure of this time needs a proposal the lead approves; then the config can name its file again.
