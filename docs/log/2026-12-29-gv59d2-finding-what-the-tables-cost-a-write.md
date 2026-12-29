---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/former-contents.ts
  - packages/core/test/unit/plane/approval-tables.test.ts
supersedes: none
---

**What.** What the approval queue's tables add to a write, on SQLite with full durability, on a PC in use, so not a result.

**Why.** The migration was allowed if a plain write's median grew by no more than 5 per cent.

**Result.** Paired writes on two copies of a log of 100,000 events, 1,200 of each kind. A new item: 1.6 per cent more, and nothing in the paired differences. A held one: 0.06 ms. A rewrite: 0.19 ms more of 5.8 ms, 3.9 per cent; an earlier form with one index more had added 6.6 per cent, so it went.

**Consequence.** A rewrite pays most, for the digest of what it replaces. It is the only write that does.
