---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV40
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/items.ts
  - packages/server/src/contract.ts
  - packages/cli/src/commands.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The final review found nothing blocking; eight points remain.

**Why.** (1) `candidatesOf` admits uppercase hex ids, so one id in two spellings counts twice; no leak; lowercase before the dedupe or refuse the spelling. (2) Under a withhold, `reachSome` counts what is out of reach by reading the whole reach (as `reachOne` does); targeted counts would bound it by the candidates. (3) `GuardResponse.filtered`'s description omits the candidates path. (4) The CLI hard-codes 200 in place of `GUARD_CANDIDATES_MAX`. (5) `GuardRequest.candidates` carries no uuid format in OpenAPI. (6) The measurement entry should say the claims ledger was checked, unchanged, not regenerated. (7) An offline demo of proposed against admitted ids, and both counts on the TUI guard form. (8) `memory_guard`'s description lost its structured fields; its input schema could carry the candidates guidance.

**Result.** Recorded; the card merges.

**Consequence.** A later Govern card takes these.
