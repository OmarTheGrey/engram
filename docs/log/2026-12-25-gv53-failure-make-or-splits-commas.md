---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - Makefile
supersedes: none
---

**What.** The first Makefile wiring of the deadline cells gave the default as `$(or $(DEADLINES),5,10,20)`. make splits a function's arguments at commas, so the default was 5 alone.

**Why.** A comma inside a make function call separates arguments, whatever the value means.

**Result.** `make -n perf-budget MEASURE=deadline` printed `--deadlines 5` before anything ran. The default is now `DEADLINES ?= 5,10,20`, and the dry run prints all three.

**Consequence.** A default that holds a comma is a variable, never a function's argument.
