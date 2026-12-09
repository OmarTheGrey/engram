---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/reason-context.ts
  - packages/core/test/property/delegation.test.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes: none
---

**What.** A third review of the second fix pass (c0cd4651 to 3a6d4fc9) gave MERGE AS IS.

**Why.** Finding B's fix runs every event reason through a new async context, which needed checking for spread and leaks.

**Result.**
- A minted key's ask over the MCP reaches the owner's record and is answered through TW17.
- Each call kept only its own tail: 42 interleaved Plane calls, 24 per backend, 32 concurrent HTTP requests.
- The chain verifies over neutralised events.
- A second agent seen mark stays refused on a fresh plan.
- Stale refusals occur in generators 3, 5, 6, 7 and 8.
- Stale, reused and made-up voice tokens are refused.
- Invariants, core, server, mcp, cli and the lints exit 0.

**Consequence.** Two points went into the ADR. The disclosure label and a clearer refusal for a missing voice guess are backlog rows.
