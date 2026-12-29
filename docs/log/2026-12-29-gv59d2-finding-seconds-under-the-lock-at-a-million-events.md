---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0078-the-approval-queue-by-index.md
supersedes: none
---

**What.** How long the queue's acts still hold the log's lock when a log is long, as the review measured them on a PC in use, so not a result.

**Why.** Three questions are answered by the database going over events, two of them inside a transaction that no other writer passes.

**Result.** At a million events a sweep of expiries held the lock for 2.2 s on SQLite and 1.5 s on Postgres. Looking for the promotions since an item's first request took 1.0 s and 0.54 s, in every act on it and again inside its commit. At 100,000 events, a tenth of that.

**Consequence.** The migration that indexes both is needed, not only wished for. It is the card's second change.
