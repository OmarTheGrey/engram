---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW31
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** The whole-project run of `@engram/cli` and four other projects together (7,901 tests), while other agents' runs loaded the machine, failed one test: `packages/cli/test/operator-key.test.ts`, "names the key's id and the log's keys under it, never the key", timed out at 30 seconds.

**Why.** The test runs `engram doctor` in process, which is slow under load; this card does not touch it.

**Result.** Rerun alone, the file passed 13 of 13. No EBUSY at teardown was met.

**Consequence.** A file that times out in a whole-project run under load is rerun alone and reported so.
