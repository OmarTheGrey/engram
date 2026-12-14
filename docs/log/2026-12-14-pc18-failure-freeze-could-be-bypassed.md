---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** The first freeze could be bypassed, which an independent review confirmed: it hashed `research/analysis/` alone, held a script only when one `SCRIPT=` was named, left the converter and the table configs out (their seed, seeds, primary set and interim items decide), read the hold from the config, so deleting `hold_to` silently turned the refusal off, and accepted any log entry as a deviation.

**Why.** It hashed what the tag's text names first and missed "and the scripts that turn a run's rows into its table", and put the hold where the thing held could remove it.

**Result.** Replaced by the freeze manifest and a milestone file at a fixed path; 28 tests on a temporary tree, each class of change refused.

**Consequence.** The `prereg-interim` tag runs `make analysis-freeze NAME=prereg-interim` and commits the file.
