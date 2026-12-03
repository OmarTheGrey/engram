---
date: 2026-12-03
author: claude-agent
type: failure
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/letta/index.ts
  - packages/adapters/test/letta/conditional-delete.test.ts
supersedes: none
---

**What.** Commit `aef2edaf` replaced the Letta adapter's source with the files adapter's, and both residue reruns failed at import (`NotMemfsRepositoryError` missing).

**Why.** For the mutation checks of the verification fixes I backed up `letta/index.ts` and `files/index.ts` under one name, their shared basename, so restoring Letta after its mutant copied the files adapter over it; I ran only the files and core tests after that, not Letta's or the type check, before committing.

**Result.** The Letta source is restored from `1c445f5e` with the V-2 change reapplied (main had not changed it); the type check is clean and the Letta tests pass (`make test-one T=packages/adapters/test/letta`, 144 passed). No row was written by the failed runs.

**Consequence.** Backups now carry the full path; the residue rows are rerun.
