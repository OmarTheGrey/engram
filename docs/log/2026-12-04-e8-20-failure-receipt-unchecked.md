---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** The erase tool's receipt first verified unchecked, not valid: `store:files` said the log names no live record in the store.

**Why.** verify-receipt needs a record the erasure leaves to tell the store from an empty or another one (finding E9.14-1); the test erased the store's only owner.

**Result.** The test seeds a team note the erasure leaves, as `packages/cli/test/erase.test.ts` does, and the receipt verifies valid.

**Consequence.** None for the code: the verifier behaved as designed.
