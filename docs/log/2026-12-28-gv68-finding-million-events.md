---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV68
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/scale/log-1m.test.ts
  - packages/core/src/log/run.ts
supersedes: none
---

**What.** The million-event case of `make test-scale`, run whole at the card's final code, passes: 950,000 reads and 50,000 items on SQLite under shred, in eight and a half minutes.

**Why.** The lead asked for the rerun. These figures replace a first run's, before the review's fix.

**Result.** A thousand events took 109 ms to append in the first tenth and 120 in the last (ratio 1.10). The rollup made 32 files (27 MB from 2.1 GB of JSON) in 172 s, the seal 21 segments (66 MB from 0.7 GB) in 87 s. The chain verified in 22 s, all 53 files in 66 s. Opening from the snapshot replayed 0 events in 2.2 s, against a million in 16 s. Database 2.6 GB; the process peaked at 1.8 GB, the log's building included.

**Consequence.** One synthetic log, one run; not Postgres. The claims ledger says so.
