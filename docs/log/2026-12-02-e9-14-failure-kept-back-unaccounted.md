---
date: 2026-12-02
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** The new kept-back case found the store check counting an item kept back by a store failure as a record the log does not account for.

**Why.** The check skipped erased ids only, not live ones.

**Result.** A record whose item is live in the projection is the log's; the check skips it.

**Consequence.** Nothing.
