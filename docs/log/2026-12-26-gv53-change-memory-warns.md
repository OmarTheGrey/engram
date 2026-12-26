---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/test/tools.test.ts
  - packages/cli/test/guard-batch.test.ts
supersedes: none
---

**What.** `engram doctor` and `engram_doctor`, on this machine's log and over `--server`, give an in-memory log the status warn, not ok; its words, "nothing survives the process", are unchanged.

**Why.** The final review of card GV53: over `engram serve --db :memory:` doctor answered "every check passed" with no warning, while normal, which loses less, warns.

**Result.** One line in `durabilityWords`, which both surfaces read. Two tests pin the status and the count of warnings, one through a running `engram serve` and `engram mcp --server`; both red before. Doctor's exit code stays 0. Pilot-run code edited: none. Registered bytes: unchanged; doctor is on no run's path.

**Consequence.** Every mode under which a power loss can lose a commit is a warning.
