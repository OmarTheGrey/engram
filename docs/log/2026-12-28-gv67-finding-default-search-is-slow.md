---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV67
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV67.md
  - packages/core/bench/guard.ts
  - research/configs/perf-budget.json
supersedes: none
---

**What.** Card GV2's guard table was run whole, on a machine in use, and the served guard does not meet its service level at 100,000 items.

**Why.** The lead gave the machine for long runs. Others' load was two to four cores (--allow-loaded), so this is not a result and stays under .engram.

**Result.** The judged cell overloaded on SQLite and on Postgres. Load alone does not explain it: one guard at a time took over three times the level's median, nearly all in the fetch, which reads about 8,000 rows for ten answers. With the text index the same guards took about a third of the time on SQLite, near the level's median on both backends.

**Consequence.** Card GV67 moves forward. The table is run again after it, on a quiet machine. Proposal P9's "Seen" must say this run was seen: that is the lead's to approve.
