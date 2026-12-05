---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW3
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/promotion.ts
  - packages/core/src/oracle.ts
  - packages/core/test/unit/plane/grant-on-candidate.test.ts
  - packages/core/test/property/invariants.test.ts
  - packages/ui/src/next-step.ts
  - "make test-one T=packages/core/test/unit/plane/grant-on-candidate.test.ts"
supersedes: none
---

**What.** Card TW3's review fix pass: the owner alone never accepts a candidate carrying a live grant (`engram/promote/owner-grants`); invariant 2's run reads as every carried grantee; refusals end with a next step the CLI and inspector show apart; the acceptance says it carries no live grant; the MCP line asks the user first.

**Why.** The review found three write routes to the release.

**Result.** Each route's test and the run's carried grantee `person:k` failed before, pass after.

Pilot-run code edited: `packages/core/src/policy/promotion.ts` and `grants.ts`.

Registered bytes: after the fix pass, MANIFEST rows h1-leakage, h1-consent-gate, h1-policy-cases and h1-gate-mutation-audit rerun by their scripts, each sha256 unchanged (`1993bb95...`, `3b0a06f4...`, `4421fd16...`, `842da604...`; 32 of 34 mutants killed, as before); nothing moved.

**Consequence.** The finding entry and backlog row closed.
