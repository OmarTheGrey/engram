---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/interim.ts
supersedes: none
---
**What.** The day's request budget counted only calls that returned a usage record, so errors, 429s and retries, which the provider counts, were missed, and nothing paced calls under the provider's 20 a minute.

**Why.** The count reused the spend ledger, which records completed calls only.

**Result.** A request meter records each request before it is sent in a ledger every interim run of the machine shares, and paces sends to 15 in any minute across them; an interim run does not start without it.

**Consequence.** Two interim runs at once share one budget and one pace.
