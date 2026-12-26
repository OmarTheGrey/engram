---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/src/policy/evaluate.ts
  - research/tests/test_gate_mutation_audit.py
supersedes: none
---

**What.** The research tests failed one of 2,071: the gate's mutation audit could not apply the mutant `I1-grant-class-ignored`. The review's fix had moved a grant's liveness test out of `liveGrants` into a function of its own, so the audience could share it, and the frozen mutant names the old lines of policy/evaluate.ts.

**Why.** The refactoring kept the rule and changed its text. The audit pins the text, so its mutants stay the ones its result was measured on.

**Result.** evaluate.ts is the base's again, byte for byte. The audience asks `liveGrants` itself, once per grant for a holder that grant names, so the rule still has one home and the audit's mutants reach the audience too. The audit's 21 tests pass.

**Consequence.** Core, server, CLI, MCP and the invariants were run whole again after this change.
