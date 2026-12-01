---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/scripts/run.ts
  - packages/runner/test/spend-cap.test.ts
supersedes: none
---

**What.** A run paused at the cap exits 4 (the ceiling keeps 3); a refusal under the cap exits 2, as every refusal before a session does. The cap is checked only for a live run (`LIVE=1`): a replay, a fixture run and a count spend nothing and are never paused or refused, though under a cap they too keep a paid ledger aside before replacing it. A live lint or fault-set run, which has no check between its calls, is checked at its start only.

**Why.** A distinct code tells the credit decision from a ceiling raise. Checking replays would make an environment-wide cap refuse fixture runs.

**Result.** The two `make run under a cap` tests in spend-cap.test.ts.

**Consequence.** Card PC8's live lints are bounded only at their start; a check between lint calls is a follow-up.
