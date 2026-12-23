---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - Makefile
supersedes: none
---

**What.** In the fix pass two gates outran the shell's ten-minute limit on one call. `uv run pytest research/tests` stopped at 40 percent under the time bound, and `make test-invariants` was stopped in its second step, the server's noninterference suite (exit 143, leaving an embedded Postgres folder busy). Neither had failed a test.

**Why.** About 25 minutes of research tests and about 18 of invariants, with four other agents on the machine.

**Result.** Each run again in parts, one after another: the research tests in three groups of files (797, 279, and 881 passed with 1 skipped: 1,957 passed), the invariants by their three recipe lines (core 60, server 50, CLI 3 passed).

**Consequence.** A long gate is run by its recipe's parts, each read by its own exit code.
