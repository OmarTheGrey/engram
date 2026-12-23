---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/guard-models.test.ts
  - packages/runner/test/rv6-endpoints.test.ts
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** The first run of the new test failed four cases: the policy text was looked for in Llama Guard's system prompt (its format puts it in the user turn); a clock stepping 2.5 ms gave 2.5 ms calls where 5 were expected; the committed fixture had no cassettes yet; and `upstreamRoutes` was called on the slot config, whose answer pin names Qwen4. The runner project then failed card R6's four endpoint cases, and the research tests the interim tier's gate D total and the run-limits list (the finding of the same date).

**Why.** Test expectations written before the code, and an old check meeting a new kind of config.

**Result.** Each fixed in the test or the check, none in the harness's behaviour; the project passes.

**Consequence.** None beyond the finding.