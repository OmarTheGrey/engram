---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW11
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - docs/conventions/testing.md
  - research/configs/gate-mutation-audit.json
  - fixtures/mutants
supersedes: none
---

**What.** The testing convention asks that a new invariant get at least one frozen mutant its test kills; invariant 1 with withholds has none in `fixtures/mutants/`.

**Why.** Adding one changes the gate mutation audit's config and result (`research/results/h1-gate-mutation-audit.json`), a MANIFEST row the card does not name, and the plan's rule 2 moves a support row only where its card names it.

**Result.** The test's bite was checked by hand instead: with the read filter's check removed (`withheld` forced undefined in `plane/read.ts`), the test fails at once with a counterexample naming the withheld item and the row that holds it.

**Consequence.** For the orchestrating session: a follow-up adds a mutant `I1W-withhold-ignored` and the invariant to the audit's config, reruns the row and writes its `measurement`.
