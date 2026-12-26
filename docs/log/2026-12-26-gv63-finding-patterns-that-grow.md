---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV63
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - scripts/pattern-steps.ts
  - scripts/test/pattern-steps.test.ts
  - docs/tasks/GV66.md
  - packages/core/src/no-bypass/computed.ts
supersedes: none
---

**What.** Other patterns grow faster than the text they read, and one can run the harness hook past its time limit.

**Why.** Asked with card GV63: the tag was not the only place that reads what a caller or a model writes. The engine does not count its steps, so a small matcher that does was written and held equal to it.

**Result.** 57 of the patterns written in the packages grow with the square or worse. The worst that others' text reaches: a command of 8,000 characters repeating `openssl enc` takes the command guard 11.7 s, and eight times that for twice the length, outside card HOOK2's work budget.

**Consequence.** Where a harness lets a call through when its hook times out, such padding is a bypass. The shell check is card GV65's, the rest card GV66's; only the tag is fixed here.
