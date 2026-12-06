---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/erase.test.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** After migration 10, three tests of `engram erase --receipt` and one of the erase tool failed: `verify-receipt` answered `unchecked` where the tests require `valid`.

**Why.** The receipt's byte check found one page with non-zero unallocated bytes after the reclaim; removing the new index did not help, nor did a second VACUUM; the page was a schema leaf (the finding entry).

**Result.** Fixed in `packages/core/src/log/sqlite-bytes.ts` by leaving the schema b-tree's pages out of the unallocated check, with a test that fails on the old scanner. The four tests pass.

**Consequence.** The finding entry records the cause.
