---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/log/snapshot.ts
  - packages/core/src/log/projection-verify.ts
  - docs/log/2026-12-24-gv19-decision-cut-checks-projection.md
supersedes: none
---

**What.** The final review's open points. On Postgres the cut's in-process replay (`compareProjection`) sends no statement under the lock, so `idle_in_transaction_session_timeout` can end it (a probe failed at timeoutMs 3000; GV18's `merkleRoot` gap, 6 to 10 s, predates this card); `verifyProjection` lifts the limit, the cut does not. The cut holds the lock longer (compare about 3 to 5.5 s of 8 to 11 s), and `comparePostings` sends one statement per posting. `snapshotChars` underestimates (3041 against 3062).

**Why.** Round 1's blocking finding is closed: the compare runs after `verifiedFirst`, under the same lock, over everything `captureProjection` saves.

**Result.** The decision entry overstates: guard latency during a cut does change, and the compare builds an in-memory SQLite copy of the log.

**Consequence.** A later card adds a keep-alive between replay batches or a bounded `SET LOCAL` timeout with a small-timeout Postgres test, rewords that entry, and fixes `snapshotChars`' comment or frame constant.
