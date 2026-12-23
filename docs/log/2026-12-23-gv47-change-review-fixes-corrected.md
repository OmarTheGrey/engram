---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/judge-check.json
  - research/analysis/judge_check.py
  - packages/runner/src/judge-check.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/judge-check.test.ts
  - research/tests/test_judge_check.py
supersedes: docs/log/2026-12-23-gv47-change-review-fixes.md
---

**What.** The review's three blocking findings closed: the source run is H1's suite member `.engram/runs/pilot-h1-live/pilot-h1-gatemem` (override `JC_SOURCE_RUN=`); only the 29 access-control refusal-leak checkpoints are counted apart; a stratum's weight is its population over its drawn replies with both verdicts. Every non-blocking point closed: the judges' rows drop `action_ok`; `FIXTURE=1` passes `--no-freeze`; the freeze holds `openrouter_provider`; tests of the live path, the cap's stop and the resume; refusals exit 2 or print a count; per-condition streams fixed.

**Why.** An independent review of the branch.

**Result.** Each with a test that failed first, in squash commit 0a51489c0 (#345). Pilot-run code edited: run.ts (`--source-run`) and the Makefile's `run` recipe (`JC_SOURCE_RUN`); `make -n run` on pilot-h1.json and rn1-gatemem-probe.json is unchanged. No preset, MANIFEST row or result moved.

**Consequence.** Corrected by card GV51.
