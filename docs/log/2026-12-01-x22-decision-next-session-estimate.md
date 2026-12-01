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
  - docs/research/preregistration.md
supersedes: none
---

**What.** The next session's high estimate is the largest billed cost of one session this invocation has seen, times 1.1; for the first session of a resumed run, the mean of the sessions it resumed, times 1.1; zero before any session is seen. A run pauses when the billed total has reached the cap or would cross it with the estimate.

**Why.** The runner has no per-session estimate and the pilots' cost rows (card PC3) do not exist; an observed session needs no new data and tracks the run's own model and benchmark. The 10 percent is pre-tag condition 7's margin. The ledger has no session boundaries, hence the mean on resume.

**Result.** `SpendCap.check`, and two tests in spend-cap.test.ts.

**Consequence.** The first session of an invocation, or one larger than any before, can pass the cap by one session per running process.
