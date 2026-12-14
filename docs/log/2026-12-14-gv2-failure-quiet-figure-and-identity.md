---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/open-loop.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** Two faults the second review found. (1) Others' CPU came from `os.cpus()` busy time, which on Windows read 2.6 cores idle and fell when an outside process burned a core: no run could be quiet and a real competitor went unseen. (2) The code hash left out the presets, the lockfile and the engines, so a resumed table could pool cells measured under different presets or SQLite and Postgres versions.

**Why.** The busy time was taken on trust without a burner test; the hash covered the code a guard runs, not all that changes a measurement.

**Result.** Per-process times and a tree-following sampler, with two burner tests; a recorded identity of ten parts checked across every part and cell.

**Consequence.** The quiet limits were set again (decision entry of this day).
