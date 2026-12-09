---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** Building the name index cost one SHA-256 per shingle per permutation, 32 digests per shingle, and spread each bucket list on every insert.

**Why.** The review timed 5,000 names at 19 seconds under load, and 3,000 identical names at 4 seconds from the quadratic spreads.

**Result.** Each shingle is now hashed once by SHAKE256 with a 256-byte output, read as the 32 permutations' 64-bit values, from the fixed seed `tw46-minhash-v2` (deterministic, seedless at run time), and buckets are appended in place. The 5,000-name test builds in 961 ms on this machine under other agents' load; its bound is 5 seconds. The signature pin was re-pinned; a grep of every remote branch found no caller of the index or signature, and card TW25's branch uses only `statedTimeBounds`.

**Consequence.** Band keys from the first pass are invalid, but none were stored.
