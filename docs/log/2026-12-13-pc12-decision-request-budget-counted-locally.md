---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/interim.ts
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** The day's request budget is the runner's own count, over every spend ledger of the machine, not OpenRouter's key counter (`GET /api/v1/key`) that the draft named.

**Why.** Reading the counter needs the key in an Authorization header, and the brief says the key is never read by Engram code; pi-ai alone reads it to call. Each spend line now carries its time, so the free calls of a UTC day are counted across runs and worktrees.

**Result.** A live interim run stops before a session, exit 6, resumable, when the day's count and the next session's estimate (the largest seen times 1.1, or the design's high shape) pass 800.

**Consequence.** Failed requests and another machine's are not counted; the 200 requests kept back cover them, and the go or no-go check confirms the UTC day boundary.
