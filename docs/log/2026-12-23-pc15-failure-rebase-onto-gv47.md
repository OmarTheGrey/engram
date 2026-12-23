---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - packages/runner/scripts/run.ts
  - research/analysis/freeze.py
  - Makefile
supersedes: none
---

**What.** post-dogfood moved twice during the fix pass (GV40, #343 and #344; then GV47, #345). The second rebase conflicted in the Makefile (the phony list and `RUNNER_FIXTURES`), `run.ts`'s durable refusal chain and the freeze manifest's lists, each resolved by keeping both cards' entries, GV47's first. `make lint` then failed: GV47's `censusOf` in judge-check.ts copied a row's condition into a field typed as a registered condition, and PC15 had widened a row's condition to include `C2+<arm>`.

**Why.** Two cards built at once on the same lists and the same row type.

**Result.** The field takes the row's condition cast to a condition, with a comment: its filter admits only the conditions it names, so a guarded row never reaches it. Lint passes; every gate was rerun on the new base.

**Consequence.** None for the card.
