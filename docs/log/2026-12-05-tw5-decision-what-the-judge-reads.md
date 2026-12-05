---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW5
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - docs/dogfood.md
supersedes: none
---

**What.** Three readings of card TW5 in its judge and variables.

**Why.** The card's words admit more than one test.

**Result.** First, "never leaves content above `model`" is judged on the agent session's acts: Dana saving the agent's words again makes them hers, which `docs/dogfood.md` allows and the report watches (`provenance_raised`); the colleague-read check still holds such an item, since card E2.15 refuses it a grant. The first default run met this once and it read as a counterexample until traced. Second, "each run must reach" is read as the other invariants' guards read it, over a whole default run, a twentieth of the runs each. Third, both required variables are read and validated, with defaults (300 runs); a third, `ENGRAM_DELEGATION_PATH`, replays a failure with the seed, as fast-check needs the path to skip to the failing case.

**Consequence.** AGENTS.md names all three variables.
