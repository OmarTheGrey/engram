---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold.ts
  - packages/core/src/policy/person-acts.ts
  - packages/core/src/plane/person-acts.ts
  - packages/core/src/plane/approvals.ts
  - packages/core/test/unit/plane/answer-hold.test.ts
  - packages/core/test/property/delegation.test.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes:
  - docs/log/2026-12-09-tw18-decision-tw62-seam.md
  - docs/log/2026-12-09-tw18-decision-delegated-acts.md
---

**What.** Card TW18 rebased onto card TW62 (#310, #311), squashed first to one commit (backup branch `tw18-backup-pre-tw62`). The hold's agent acts are now ADR 0071's person acts: `hold-mark`, `hold-unmark`, `hold-release`, `hold-edit`, `hold-decline`, each on core's plan (POST /acts/plan), refused without one or on a stale one, ending with core's clause in the reason context, one notice per plan on TW62's list. The card's own notice event (`engram/hold/delegated`) is gone. Routes pass `delegationOf`; MCP `twin_hold` and `twin_held` take TW62's plan step; `memory_reject` too. Delegation invariant: generator 9.

**Why.** The coordinator's instruction once TW62 merged: one notice list, one plan check.

**Result.** Twin toolset 4,278 of 4,300 characters; 62 tools. ADR 0053's amendment and a dated section of ADR 0071.

**Consequence.** No notice path of the card's own remains.
