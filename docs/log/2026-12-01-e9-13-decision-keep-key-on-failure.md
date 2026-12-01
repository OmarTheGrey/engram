---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** The key is not shredded when a store failure kept an item back.

**Why.** That item is still projected, and the rerun that erases it needs its plaintext's hashes.

**Result.** Tested: the first offboarding keeps the key and says so; the rerun shreds it.

**Consequence.** A store that never recovers keeps the key live until the person scope is erased.
