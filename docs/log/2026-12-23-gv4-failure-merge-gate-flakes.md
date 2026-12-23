---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - docs/log/2026-12-07-tw11-failure-canary-digits-in-hash.md
  - docs/log/2026-12-23-gv4-failure-harness-timeout-under-load.md
supersedes: none
---

**What.** Two project runs failed at GV4's merge, on the rebased head with the gate scripts running side by side. The CLI project's `tools.test.ts` secrets test found `4417` inside `engram_log_checkpoint`'s chain head (`f9af7d34417b...`); core's `guard-harness.test.ts` timed out at 300 seconds on Postgres.

**Why.** The first is the canary flake TW11 logged: four canary digits occur in a hex hash by chance. The second is the load the builder logged.

**Result.** Each rerun alone on the same tree, exit 0: the CLI project whole (113 files) and the harness file (33 tests). Neither reproduces alone.

**Consequence.** The canary flake has now met three merges; a later card should give the suite a canary that cannot occur in hex.
