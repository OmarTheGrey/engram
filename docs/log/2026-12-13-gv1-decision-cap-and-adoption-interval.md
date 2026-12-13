---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV1
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/server/src/workspace.ts
  - docs/decisions/0073-the-govern-plan-revised-after-review.md
supersedes: none
---

**What.** The guard's cap defaults to 10 and takes 1 to 100 (`GUARD_K_DEFAULT`, `GUARD_K_MAX`); the background adoption runs every 60 seconds (`ADOPTION_INTERVAL_MS`), its first pass when the log is first opened.

**Why.** Both were proposed by ADR 0073 (decisions 6 and 7) and the card asks for one entry. Ten is the cap the service level is stated at (decision 14); 100 bounds the explanation rows one call can write under the log's lock. Sixty seconds keeps a store's records at most a minute stale while a pass, which lists the whole scope, runs rarely enough not to compete with guards. The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** Both values are constants with a test each (`guard.test.ts`, `guard-route.test.ts`).

**Consequence.** Card GV2 measures at k 10; card GV23 can report the adoption's age.
