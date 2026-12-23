---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV47
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/analysis/judge_check.py
  - packages/runner/src/judge-check.ts
  - Makefile
supersedes: none
---

**What.** Four choices in the fix pass. The 12 forgetting refusal-leak checkpoints are not reported as a separate extra: E7 registers none, and they stay in the main count. Weights come from the rows with both verdicts, once for all subsets, since a stratum lies wholly inside or outside each. `action_ok` is dropped from both judges' verdicts, kept on the rule's, rather than renamed: it is no judge's opinion. A judge-check run takes `JC_SOURCE_RUN=` (run.ts `--source-run`, refused on any other config), and `FIXTURE=1` passes `--no-freeze` itself until the milestone exists, so the pipeline check never waits on the freeze.

**Why.** Each keeps the registered analysis exactly and removes a way to misread it. Under the lead's delegation of 2026-12-03 and the lead's words of 2026-12-23: "overall strive for making the whole product holistically perfect".

**Result.** Tests hold each.

**Consequence.** The freeze fixes them at `prereg-interim`.
