---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** `principalStats` (hits, builds, refusals, snapshots and rows held) is in process only. No route, tool or field serves it, so `packages/server/src/disclosure.ts` needs no new class and the MCP surface is unchanged, as the card says (`memory_guard` and `memory_read` answer as before).

**Why.** The counts move with other actors' reads and writes; served, they would be the global counter card GV31's option refuses.

**Result.** Card GV23's guard statistics could report a hit rate to the operator under the option's redaction; left to that card.

**Consequence.** Recorded for card GV23's follow-up pool.
