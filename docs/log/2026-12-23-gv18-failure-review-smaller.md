---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/test/log-cut.test.ts
  - packages/core/test/property/segments.test.ts
  - Makefile
supersedes: none
---

**What.** Smaller misses the review found. A cut wrote its file inside the transaction, so a failed commit left it under the name the next cut takes, raising a raw EEXIST forever. Two MCP cuts in one second refused each other's default folder. An explain of a rolled-up read answered nothing. The segment property let a manifest edit and a dropped segment pass vacuously. `make test-invariants` ran no content seal under shred. ADR 0038 lacked a blank line; the summary miscounted log entries (10, not 11).

**Why.** Each path was tested only where it succeeded.

**Result.** Each has a test that failed or was absent first, then a fix: a temporary file renamed after the commit, a numbered folder, a named rollup, the guards required, both properties in the target.

**Consequence.** None open.
