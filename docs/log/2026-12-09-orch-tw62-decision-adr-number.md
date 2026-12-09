---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0071-every-person-act-through-the-mcp.md
  - docs/decisions/README.md
supersedes: none
---

**What.** Card TW62's ADR, drafted as XXXX, is numbered 0071 at merge, and every reference on the branch is renamed with it. Two sentences were added to its Consequences: clause-shaped text in a deny event, or outside any reason context, is kept as it is; and a minted key's ask carries the cautious `source: "model"` label in the disclosure record. `reason-context.ts` now names the callers that append outside a context.

**Why.** ADR numbers are assigned at merge (round 3 addendum). TW19 took 0070 at its merge (#308). The two sentences close non-blocking points of the third review.

**Result.** `make api`, `make skill`, `make api-check`, `make lint` and `make lint-docs` exit 0 after the rename.

**Consequence.** The next free ADR is 0072. Relabelling the minted key's ask is a backlog row.
