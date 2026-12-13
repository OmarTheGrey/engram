---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC12
chapter: implementation
pillar: research
hypothesis: H3
evidence:
  - research/configs/interim/interim-h3.json
  - packages/runner/src/interim.ts
supersedes: none
---

**What.** H3's interim config is written and counted, and its live run is refused until card PC8 gives the lint runner a per-call check.

**Why.** A lint or fault-set run is not journaled: it records its usage at its end, cannot stop before a session and cannot resume. Its 2,540 requests need more than three days at 800 a day, so it must stop at each day's budget and go on the next, which only a journaled runner can do. Its paid run is refused under a cap for the same reason (card X22), so the two wait together.

**Result.** The class rule refuses an interim run of any benchmark other than GateMem, MEM-INV-Bench and LongMemEval, and `make interim` says why.

**Consequence.** If card PC8 lands after gate D, H3's interim row is recorded as not shown with this reason.
