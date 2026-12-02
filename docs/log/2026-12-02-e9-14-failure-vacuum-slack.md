---
date: 2026-12-02
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
supersedes: none
---

**What.** A first slack check that counted every freeblock found slack after VACUUM and a truncating checkpoint, though no canary was left.

**Why.** VACUUM's rebuilt pages keep freeblocks and non-zero unallocated bytes.

**Result.** With `secure_delete` on before VACUUM the unallocated space is zeroed; a freeblock whose body is zero is not counted. The probe then agreed with the canary search in all three states.

**Consequence.** The reclaim runs `secure_delete` first.
