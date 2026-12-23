---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - Makefile
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** Rebasing PC14 onto GV47 (#345) conflicted in three files, each where both cards appended to the same list: the Makefile's .PHONY line and RUNNER_FIXTURES, the freeze's THESIS_SCRIPTS, THESIS_CONFIGS, THESIS_TARGETS and its input docstring, and test_freeze.py's expected manifest and script list.

**Why.** GV47 put the judge check's script, configs and target under the freeze, and PC14 put E1's instruction arm and F2 there.

**Result.** Each list now holds both cards' entries, GV47's first; no logic changed. The Makefile replays 18 runner fixtures, GV47's two and PC14's two among them. PC14's keyed scripted judge falls back to the checkpoint's own reply, so GV47's source fixture replays unchanged.

**Consequence.** The freeze covers both cards' analysis code before the prereg-interim tag.
