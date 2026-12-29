---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/src/db/postgres.ts
supersedes: none
---

**What.** Postgres goes on planning some of the kept reads at every call.

**Why.** It turns to a plan made without the parameters only where it reckons that no dearer. ADR 0024 said it does so after five calls, always.

**Result.** The review looked on an analysed log: the read of the events after a head ran by a generic plan in none of 179 calls, nor, under clearance, did the count of the reach and the asker's own items. Those reads gain nothing by their names and lose nothing. The others, the fetch among them, do run by one.

**Consequence.** ADR 0024 is corrected. Forcing generic plans is not proposed, since the figures were taken with Postgres's own choice.
