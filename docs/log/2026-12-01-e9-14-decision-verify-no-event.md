---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/cli/src/audit.ts
  - packages/cli/src/log.ts
supersedes: none
---

**What.** `engram verify-receipt` appends no event and is not gated as a read.

**Why.** `residue.ts` asks a surface exposing its ungated scan to gate it and record the decision (rules 2 and 3); the verifier also calls stores directly.

**Result.** The verifier makes no policy decision and returns no content, id or record: counts and the checks' words. It needs the log's database and the store, which only the operator holds, as `log verify` and `audit verify`, which append nothing either. Its store calls are in core, like `offboard.ts` and `residue.ts`.

**Consequence.** If the lead wants every audit read logged, a later card can append one audit event per verification.
