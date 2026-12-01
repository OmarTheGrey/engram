---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-roster.json
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** For the pilots' spend cap, M1's list-to-catalogue ratio is the pinned endpoint's: 0.168182 for input, 2.171717 for output, 4.409091 for cache reads (`wafer/us` at 0.111, 4.3 and 0.097 over pi-ai's 0.66, 1.98 and 0.022). The registered 2.0 and 2.0 stays in the pre-registration as the full-size design's figure. The orchestrating session's decision, under the lead's delegation.

**Why.** The cap must count the bill actually charged, and a pinned call is billed at `wafer/us`'s price. This changes what is counted, not what is spent, so it is not promoted to the lead.

**Result.** Each roster ratio now carries `cache_read` beside `input` and `output`, or a `cache_read_reason` where either price is missing; the test refuses a ratio with neither.

**Consequence.** After card X22 merges, the roster's entries go into `research/configs/spend-ratios.json`, keyed by model and endpoint.
