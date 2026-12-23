---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - fixtures/bench/gatemem/judge-check-second-judge-script.json
  - research/analysis/freeze.py
  - packages/runner/src/judge-check.ts
supersedes: none
---

**What.** Three slips on the way. The first recording put the second judge's unparseable reply on a checkpoint and condition the draw did not take, so the fixture held no missing verdict; the reply moved to one it takes and the cassettes were recorded again. A PowerShell edit wrote a carriage return into a docstring of freeze.py (a backtick before `r`), caught on reading the diff. Biome refused an assignment inside an expression in the summary's counter.

**Why.** The draw was not known before the first recording; PowerShell reads a backtick as an escape inside double quotes.

**Result.** Each fixed; the file holds no carriage return and the tests assert the missing verdict.

**Consequence.** Edits with backticks go through a Node script, not a PowerShell string.
