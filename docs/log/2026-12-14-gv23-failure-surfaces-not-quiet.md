---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV23
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-surfaces.json
  - research/scripts/guard_surfaces.py
  - packages/core/bench/guard-surfaces.ts
  - research/configs/guard-quiet-limits.json
supersedes: none
---

**What.** `make guard-surfaces` ran once on the build machine, waiting up to ten minutes a surface for quiet. No surface was quiet: others' load was 5.8 to 31.3 cores on average before and 7.0 to 31.0 during, against limits of 1 and 2.5. Every surface answered all 51 guards with no error.

**Why.** Other agents' test runs, and this card's own `make test` in another process tree, shared the machine.

**Result.** The script wrote its table to `.engram/guard-surfaces/table.json`, marked not quiet: not a result, and left `research/results` untouched; no MANIFEST row. Its figures (warm p50 from 4.4 ms over MCP to 17.7 ms with an API key) are not a result.

**Consequence.** The row waits for a quiet machine, as card GV2's table does.
