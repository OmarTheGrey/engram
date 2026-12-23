---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** The independent review found that under `erasure.mode: shred` a guard on the index wrote each matched word of a sealed person-scope item into its explanation row as a `term:<word>` component, so a word of sealed content sat in plaintext in `explanations`. The index itself held none, which is all the shred test checked.

**Why.** The decision entry 2026-12-23-gv5-decision-shred reasoned about the index's tables only; the explanation row is written by the same guard and outlives the key in any copy taken before an offboarding.

**Result.** Reproduced first: the extended shred test, which scans every table of the log on both backends for a word only the sealed item holds, failed. Fixed by naming places instead of words (change entry 2026-12-23-gv5-change-review-fixes); the test passes on SQLite and Postgres, a grantee's guard included.

**Consequence.** A shred test now scans the whole log, not one table family.
