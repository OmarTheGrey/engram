---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW8
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/scripts/gate_mutation_audit.py
  - research/scripts/policy_cases.py
  - research/scripts/consent_gate.py
supersedes: none
---

**What.** The three registered rows card TW8's Guard names were rerun by their scripts from their configs on the branch at c841c514 and after the review fix pass at c6f99f17 (which changed `plane/origins.ts`), over main at 29e8f5db, and once more rebased over main at 5b61c263 (card TW12 in), into a scratch folder: `h1-gate-mutation-audit`, `h1-policy-cases` and `h1-consent-gate`.

**Why.** The card edits code those rows reach (`plane/write.ts`, `policy/options.ts`, `policy/cedar.ts`, `twin/slots.ts`, `portable.ts`, the route table); the plan's rule 2 asks for proof that no registered byte moved.

**Result.** Each time each regenerated file's sha256 equals its MANIFEST row: 1dca01a6af889fa02795fc1e02a97b59398564b15930c851349d3b3297b3497d, 4421fd16c92943043eaa5f5facb008d301971a8e9deff942d49f05137598abb7 and 3b0a06f43051c2594424e348d503a8764b8ec31d2023e70c6e87b5896d48ec14. No registered byte moved.

**Consequence.** Only the unregistered row `h1-leakage` moves, as the card names (the measurement entry).
