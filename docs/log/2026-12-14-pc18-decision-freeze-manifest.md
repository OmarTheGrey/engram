---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - "make analysis-hash"
supersedes: docs/log/2026-12-14-pc18-decision-analysis-hash-and-hold.md
---

**What.** The freeze manifest: 42 files today (15 analysis, 4 scripts, 1 helper, 5 converter, 5 configs, 12 input parts). Python imports are walked fully; the converter's TypeScript imports by value one level (config.ts, mem-inv-probe.ts, h1-rows.ts), `import type` left out; configs hashed less `how_to`, `hold_to`, `comment` and `comments`; of an input file, only what the script reads (an items list, the sensitivity items, the ttl questions). A deviation is a `decision` entry that calls itself a deviation and names each changed file.

**Why.** The documentation convention has no deviation type, and a deviation is a choice another person could make differently. One level keeps the converter's runtime shapers without hashing half the runner; a spend cap in an interim config decides nothing.

**Result.** Tested on a temporary tree.

**Consequence.** An edit to runner config.ts or mem-inv-probe.ts after the tag needs a deviation entry.
