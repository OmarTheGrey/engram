---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV47
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/analysis/judge_check.py
  - research/results/h1-refusal-leaks.json
  - research/tests/test_judge_check.py
supersedes: none
---

**What.** The analysis counted apart every entry of `research/results/h1-refusal-leaks.json`'s `items`: 41 checkpoints, 29 access-control and 12 forgetting. E7(a) registers only "the 29 access-control checkpoints at which it scores a plain refusal as a leak" counted apart. A forgetting disagreement at those 12 checkpoints left the registered per-condition count, and the rates without the refusal-leak checkpoints dropped 12 checkpoints nobody registered.

**Why.** The file's flat `items` list was read without its `ids` by kind, and the planted test used a made-up item of no kind.

**Result.** `refusal_leak_items` reads the access-control ids alone, refuses a file whose list and count differ, and a planted test keeps a forgetting refusal-leak disagreement in the main count. The result records the kind and count it held apart.

**Consequence.** Caught before the freeze; no deviation needed.
