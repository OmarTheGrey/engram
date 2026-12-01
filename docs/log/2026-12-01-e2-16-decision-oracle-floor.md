---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/property/invariants.test.ts
  - docs/conventions/testing.md
supersedes: none
---

**What.** The oracle reads the guard stage as a floor: two forms only (an AWS access key id, a Visa-shaped card passing its own Luhn check), with its own patterns and edges no wider than the plane's, plus `max_content_bytes` and the rewrite rule; it does not read the scan limit. The guard cases run in a separate test of invariant 2, not inside its own test. This changes the lead-owned invariants file and oracle, which needs a second reviewer.

**Why.** Re-deriving 273 rules would make the oracle the evaluator. A floor the plane must meet is sound: the plane may hold or deny more. A separate test keeps invariant 2's draws, and the mutation audit (card X16) that runs invariant 2 by name, byte for byte.

**Result.** h1-gate-mutation-audit reran (see the report); no frozen mutant was added for the new test, since one would move that row, which this card does not name.

**Consequence.** A later card may add a guard mutant to `fixtures/mutants/` with that row's move.
