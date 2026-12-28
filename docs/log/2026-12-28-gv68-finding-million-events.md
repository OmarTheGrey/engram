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

**What.** The million-event case of `make test-scale`, run whole, passes: 950,000 reads and 50,000 items on SQLite under shred, in 13 minutes.

**Why.** The lead asked for the rerun once the cut was fixed.

**Result.** A thousand events took 215 ms to append in the first tenth and 195 in the last (ratio 0.91). The rollup made 32 files (27 MB from 2.1 GB of JSON) in 252 s; the seal 21 segments (66 MB from 0.7 GB) in 133 s. The chain verified in 32 s, all 53 files in 81 s. Opening from the snapshot replayed nothing in 2.1 s, against a million events in 17 s. Database 2.6 GB; the process peaked at 1.3 GB, the log's building included.

**Consequence.** One synthetic log, one run, another card building beside it; not Postgres. The claims ledger says so.
