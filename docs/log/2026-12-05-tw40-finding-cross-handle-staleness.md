---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/consent-cross-handle.test.ts
  - packages/core/src/plane/commit.ts
supersedes: none
---

**What.** The review's F3: no test showed that a declaration made on another handle, between a decision and its commit, makes the decision stale.

**Why.** Commit's staleness check reads the scope's marks again (Basis.consent); only a test across two real connections shows it holds.

**Result.** Two connections to one log, on SQLite and embedded Postgres: the first paused at its store write; the second declares an opt-out covering it. The write is refused at commit under `engram/write/conflict` and nothing is stored; an owner's acceptance of a covered candidate under `engram/promote/conflict`, the candidate kept; a declaration in another person's scope lets the write land. Six tests pass.

**Consequence.** Closed.
