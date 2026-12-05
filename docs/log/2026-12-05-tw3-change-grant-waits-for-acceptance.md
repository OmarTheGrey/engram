---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW3
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/grants.ts
  - packages/core/src/oracle.ts
  - packages/core/src/dogfood.ts
  - packages/mcp/src/agent/tools.ts
  - packages/core/test/unit/plane/grant-on-candidate.test.ts
  - "make test-one T=packages/core/test/unit/plane/grant-on-candidate.test.ts"
  - "make test-invariants"
supersedes: none
---

**What.** For card TW3, `evaluateGrantChange` refuses a live grant added to a candidate in its owner's own person scope (`engram/grant/candidate`); the oracle, a sixth run of invariant 2, the MCP `next:` line and the dogfood report's `watch.accept_then_grant` follow.

**Why.** An owner's acceptance released a grant chosen before it (card TW1's finding).

**Result.** Before: allowed, and Sam read the item at acceptance. After: refused, Sam reads nothing until a grant after acceptance. Dropping the condition fails the acceptance test and the new run.

Pilot-run code edited: `packages/core/src/policy/grants.ts` (loaded with the Plane); `oracle.ts` and `dogfood.ts` are not in core's index.

Registered bytes: MANIFEST rows h1-leakage, h1-consent-gate, h1-policy-cases and h1-gate-mutation-audit rerun by their scripts, each sha256 unchanged (`1993bb95...`, `3b0a06f4...`, `4421fd16...`, `842da604...`; the audit still kills 32 of 34 mutants, the same two surviving); nothing moved.

**Consequence.** Report formats 6 and 7.
