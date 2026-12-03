---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/XXXX-durable-runner-tasks-and-record-of-truth.md
  - packages/runner/src/durable/run.ts
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** At most `ENGRAM_RUNNER_WIDTH` sessions (default 4, at most 16) are in flight or unwritten, written in config order; a live run under a spend ceiling or the spend cap runs one at a time.

**Why.** Pi Durable 1.3.0's scheduler starts every ready task at once and has no concurrency setting, and the X22 cap estimates the next session from the ledger's growth between two checks, true only of a serial run.

**Result.** The journal's checks run before every new task, and after a reopen every unfinished task passes them before scheduling starts (a planted pending task under a cap of 0.12 makes no call; the provider stays at 4 calls). Under a ceiling of 0.03 the durable run stops where the default runner stops: two sessions, four calls, 0.04 spent.

**Consequence.** ADR XXXX, decisions 4 and 5; backlog row "Parallel live runs under a spend limit".
