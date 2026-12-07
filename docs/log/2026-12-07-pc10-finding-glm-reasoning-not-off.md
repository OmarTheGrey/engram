---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: PC10
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** pi-ai 1.3.0 cannot turn GLM-5.3's reasoning off: its `thinkingLevelMap.off` is null, as for M2, GLM 5.3 Flash.

**Why.** A switch to the fallback would change more than the model if it also changed the reasoning configuration.

**Result.** On a switch GLM-5.3 runs at its provider's default effort, its reasoning tokens priced inside its output tokens; the roster sends it no `reasoning` parameter (`roster[M1-fallback].parameters`). Flash maps off to `none`, as V4 Pro did, so M1 still runs with reasoning off.

**Consequence.** The pre-registration says so, and a switch's pull request reruns the estimates with the reasoning allowance the pilot design uses for a model that cannot turn reasoning off.
