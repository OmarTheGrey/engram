---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - packages/runner/scripts/run.ts
  - research/analysis/freeze.py
  - packages/runner/test/judge-check.test.ts
supersedes: none
---

**What.** Smaller misses the review found. The judges' rows carried `action_ok`, GateMem's deterministic action match, as if each judge's. `make judge-check FIXTURE=1` exited 2 before the freeze unless NO_FREEZE=1, which the AGENTS.md line did not say. The freeze left out `openrouter_provider`, so the openai/flex pin could move after the tag. The live path, the cap's stop and the resume had no test. A resume onto another draw threw (exit 1), and COUNT=1 on a stopped source printed a stack. A condition missing from a subset shifted the others' resampling streams.

**Why.** Each path was written without a test reaching it.

**Result.** Each fixed with a test that failed first. The first draft of the live test expected a call per row; two seeds with the same reply share one cache key (ADR 0017), so 40 rows made 31 calls, and the test now counts calls against the cassettes.

**Consequence.** None.
