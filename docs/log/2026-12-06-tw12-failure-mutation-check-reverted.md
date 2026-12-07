---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW12
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/grants.ts
supersedes: none
---

**What.** A hand mutation check (the version check disabled with `sed`, the acceptance test run, the file restored with `git checkout`) restored the committed file, which threw away the uncommitted version check itself.

**Why.** `git checkout <file>` returns the file to the index, not to the state before the mutation; the edit had not been committed.

**Result.** The file was restored from a copy taken before the mutation, and the diff was checked line by line. The mutation itself did what it should: the stale case failed with the check disabled.

**Consequence.** A mutation is reverted from a saved copy or by the inverse edit, never by `git checkout`, while the code under test is uncommitted.
