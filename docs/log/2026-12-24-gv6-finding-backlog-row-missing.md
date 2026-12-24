---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-24-gv6-decision-durability-table-backlogged.md
supersedes: none
---

**What.** The durability latency table was backlogged (the decision of the same date), but the backlog of long runs had no row for it.

**Why.** The builder named it in PR.md alone; the backlog file is the orchestrating session's to edit, from each agent's final message.

**Result.** The row is in this fix pass's final message: the four harness runs (`node packages/core/bench/guard.ts ... --durability full|normal` on SQLite and Postgres at 100,000 items), then research/scripts/durability.py into research/results/gv-durability.json, its MANIFEST row, `make results-register`, `make claims-ledger`, `make results-page` and its measurement entry.

**Consequence.** The orchestrating session copies it into the backlog.
