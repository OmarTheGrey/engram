---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-hits-work.test.ts
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
supersedes: none
---

**What.** Two things a guard does still grow faster than its answer, and its slowest commits are the disk's.

**Why.** Part d of the card asks for each to be named.

**Result.** First, the matches: a row each up to the fetch's limit of 1,000, since each is ranked. Second, the items granted to the asker outside its scopes: a row and a body each, about 5 microseconds on SQLite, whether they match or not. Seeking their postings instead was three to twenty times slower. A posting for each grant's holder would remove this, and needs a migration. The record stage's 99th percentile was 9 to 22 ms on a busy disk even with SQLite's checkpoints turned off, so it is the sync that full durability asks for.

**Consequence.** No migration is asked for: 1,000 granted items cost 5 ms. Checkpoints stay as they are.
