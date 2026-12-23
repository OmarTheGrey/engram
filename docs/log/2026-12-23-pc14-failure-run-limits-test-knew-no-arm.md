---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_run_limits.py
  - research/configs/pilot-design.json
  - "uv run pytest research/tests -q"
supersedes: none
---

**What.** The full research suite failed one test, `test_every_pilot_session_config_has_the_turn_limit_and_no_run_ceiling` (1 failed, 1,961 passed): it reads every `pilot-*.json` experiment config and looks its cap up in the design's result, which lists the pilots' configs only, so E1's six raised a key error.

**Why.** The test predates evaluation arms written by the design's writer.

**Result.** It now also reads the design config's `arms` block and expects each arm config to carry its pilot's cap (H4's, 46.21) until card PC19 writes the paid window's; the turn limit and the absent run ceiling are checked on E1's six too. The file passes alone, 240 with the freeze and E1's tests.

**Consequence.** Card PC19 changes that expectation to E1's step when it moves the caps.
