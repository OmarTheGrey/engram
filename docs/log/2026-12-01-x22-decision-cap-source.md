---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/test/spend-cap.test.ts
supersedes: none
---

**What.** When both `ENGRAM_SPEND_CAP_USD` and a config's `spend_cap_usd` set the cap, the lower holds, and the stop names its source; an environment value that is not a positive finite number refuses the run, exit 2.

**Why.** The card left the precedence open. The cap is one programme-wide number; a second source can only be a reason to be stricter, never to spend more, so taking the lower cannot widen the cap by accident. The cost: raising the cap to resume means raising both sources when both are set.

**Result.** `capSetting` in spend-cap.ts; the test "the cap is read from the environment or the config's spend_cap_usd, the lower when both" covers each case.

**Consequence.** The operator sets the programme's cap once in the environment; no registered config sets the field, and it is not fingerprinted, so a raised cap resumes a paused run.
