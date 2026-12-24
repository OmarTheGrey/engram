---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** The card's decision field. The fetch's limit under a deadline is 50 candidates per millisecond left, whole, at most the plane's own, 0 with none left: at the default 1,000, 20 ms fetches in full, 10 ms half, 5 ms a quarter; card GV2's cells calibrate it. The rank walks admitted candidates in candidate id order (a retriever's own order with candidates) and stops when no time is left. The deadline is relative to the call's start on the injected timer, since core reads no clock: a plane without one refuses a deadline.

**Why.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project". A linear rate is the simplest stated mapping; id order is today's stable tie order.

**Result.** DEADLINE_FETCH_PER_MS and deadlineFetchLimit in read.ts.

**Consequence.** A calibration changes one constant.
