---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** Review note E9.13-8, partly open: the unwrap is cached per handle, but each sealed body still reads its key's row once.

**Why.** Reading the row keeps a shred on another handle seen at once.

**Result.** Tested: ten sealed bodies read three times unwrap the key once.

**Consequence.** If the query shows in the perf budget, a later card caches the row with an invalidation on shred.
