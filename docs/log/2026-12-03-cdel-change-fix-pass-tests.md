---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/conditional-purge.test.ts
  - packages/adapters/test/mcp-memory/conditional-delete.test.ts
  - packages/adapters/test/conformance/broken.ts
supersedes: none
---

**What.** Tests for the write-back and the log re-check on the conditional path (CDEL-3, 4), mcp-memory's copy lines (CDEL-9) and a broken adapter aimed at "absent" (CDEL-10).

**Why.** Each guarded behaviour survived its mutant.

**Result.** The write-back test (an edit adopted elsewhere, then the refused bytes back before the delete) fails when the write-back is skipped; the re-check test (a team item takes the ref after the refusal) fails without it, so it is not redundant; the copy test fails without the removal; the meta-test fails when the absent case is weakened. `make test-one T=packages/core/test/unit/plane/conditional-purge.test.ts`: 14 passed.

**Consequence.** None.
