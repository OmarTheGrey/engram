---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/src/log/facet-commit.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the full core run of the fix pass, `consent-counts.test.ts` failed: an offboarding with no declaration asked 60 statements where 58 are pinned. The facet committer had asked whether the log keeps a digest key (two statements) before looking the key up. Card GV2's tiny harness on Postgres also passed its 300-second limit again, under four other agents' load.

**Why.** The committer used `keepsDigestKey`, which checks the table and then a row; every log the plane opens is migrated, so one lookup of the first key answers both.

**Result.** One statement now; the pin moves to 59 with its reason. The rerun of the whole core project passed, the harness included (6,083 tests).

**Consequence.** An offboarding pays one statement for the commitments on a log without facet withholds.
