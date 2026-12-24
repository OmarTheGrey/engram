---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - Makefile
supersedes: none
---

**What.** The independent review's make test-invariants run at b70d864db: the core half passed (12 files, 97 tests, 850 s), then the reviewer's own 20-minute cap stopped it in the served noninterference step (exit 124), so the CLI's MCP noninterference step did not run.

**Why.** A cap set by the reviewer, not a failure of the suite.

**Result.** The fix pass reruns make test-invariants as its commands in chunks, each by its own exit code (PR.md lists them).

**Consequence.** The merge step reruns it whole.
