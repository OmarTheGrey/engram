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

**What.** The oracle reads the guard stage as a floor: two forms only (an AWS access key id, a Visa-shaped card passing its own Luhn check), with its own patterns and edges no wider than the plane's, plus `max_content_bytes` and the rewrite rule; it does not read the scan limit. The guard cases run in a separate test of invariant 2, not inside its own test. A second reviewer is needed (lead-owned file).

**Why.** Re-deriving 273 rules would make the oracle the evaluator; a floor is sound, since the plane may hold or deny more. A separate test keeps invariant 2's draws and the X16 mutation audit's bytes.

**Result.** h1-gate-mutation-audit reran (see the report) unchanged; no frozen mutant was added, since one would move that row.

**Consequence.** A later card may add a guard mutant to `fixtures/mutants/` with that row's move.
