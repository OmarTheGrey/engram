---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_run_limits.py
  - research/configs/pilot-h1-gatemem.json
supersedes: none
---

**What.** `test_every_experiment_config_of_the_runner_is_listed` in `research/tests/test_run_limits.py` failed once the pilot configs existed: it lists every experiment config and expects only the four registered ones, each with a spend ceiling from the cost table.

**Why.** The pilot configs are experiment configs too, but carry the programme-wide cap, which no registered config sets, and no per-run ceiling.

**Result.** The listing now leaves out configs that carry `spend_cap_usd`, and a new test holds every pilot session config to the cap of 250, the turn limit of 8 and no run ceiling; 62 tests pass.

**Consequence.** Card X22's test file is a shared file this card edited.
