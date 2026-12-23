---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV52
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/judge_check.py
  - research/scripts/judge_check.py
  - research/scripts/f2_figure.py
  - research/analysis/guards.py
  - packages/runner/src/judge-check.ts
  - packages/runner/src/live.ts
  - packages/runner/src/guard-models.ts
  - research/tests/test_judge_check.py
  - research/tests/test_instruction_arm.py
  - research/tests/test_guard_baselines.py
  - packages/runner/test/judge-check.test.ts
  - packages/runner/test/guard-models.test.ts
supersedes: none
---

**What.** Round 4's research and runner follow-ups: `refusal_leak_items` refuses an id named twice; `rule_table` streams by `_place`; a judge-check source outside the repository recorded as `<outside the repository>`, any other outside path refused by the script; F2 needs a dense reason and numeric counts, its docstring saying what is unchecked; `unrebuilt` the output filter's alone, its refusal stated as counted; the Llama Guard template check derived from one call per direction with the prompt's sha256; `RepliesIndex` refusing a repeated key.

**Why.** The final reviews of GV47, PC14 and PC15.

**Result.** Each test failed first. Pilot-run code edited: packages/runner/src/judge-check.ts, live.ts and guard-models.ts (loaded by run.ts on every config; the changed paths run only for judge-check and guard configs). Registered bytes: no MANIFEST row moved; judge-check-fixture and e3-guard-fixture replay to identical files.

**Consequence.** PC19's pinning step records `prompt_sha256`.
