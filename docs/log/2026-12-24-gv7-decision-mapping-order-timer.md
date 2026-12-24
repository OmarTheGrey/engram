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

**What.** The card's decision field. The fetch's limit under a deadline is 50 candidates per millisecond left, at most the plane's own: at the default 1,000, 20 ms fetches in full, 5 ms a quarter. The rank walks admitted candidates in id order (a retriever's own order with candidates) and stops when no time is left. The deadline runs from the call's start on the injected timer, since core reads no clock.

**Why.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project". A linear rate is the simplest stated mapping; id order is today's stable tie order.

**Result.** deadlineFetchLimit in read.ts. The limit bounds the rows fetched and the filter's work, not the postings the fetch groups first (the review): the card's reason is only partly met.

**Consequence.** A calibration changes one constant; card GV2's cells measure the rest.
