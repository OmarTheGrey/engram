---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/timeline-table.ts
  - packages/core/test/unit/plane/timeline-fill.test.ts
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
supersedes: none
---

**What.** A batch of the fill behind the answers commits without a sync of its own: `synchronous = NORMAL` for that transaction on SQLite, then put back, and `synchronous_commit` off inside it on Postgres.

**Why.** The sync waits for the disk while the log is held: 7 to 11 ms a batch, and in each run one to three that took 0.25 to 2.4 s. What a batch writes is made from the events and is lost whole with its mark, so a power cut costs a batch made again.

**Result.** The worst commit fell to tens of milliseconds. Every event still commits at full durability. A test reads the setting during a fill, after one, after one that fails, and in a fill made for an answer, which may run inside someone's act and so syncs.

**Consequence.** The speed card's third rule stands.
