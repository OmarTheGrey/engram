---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/unit/plane/approval-tables.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** In a whole pass of the vitest projects with the files in an order drawn from seed 20270102, the test server cancelled an ANALYZE after 30 seconds.

**Why.** On Postgres a bare ANALYZE reads every schema of the database. The run's workers share one server, and it keeps the migrated schemas this card uses again, so two plan tests paid for everybody's tables.

**Result.** Both now analyse the tables of their own schema (`analyse`). Of 18,781 tests the pass failed seven, none by what one file left another: this one, a sentence wrapped by the temporary folder's path in the terminal's key tests (repaired), and five for want of a Python environment in the worktree that ran them.

**Consequence.** No source of core runs a bare ANALYZE. A test that asks the server for something asks it for its own schema.
