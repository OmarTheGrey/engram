---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/load.ts
  - packages/core/test/unit/policy/load-options.test.ts
  - packages/core/policies/medium.yaml
supersedes: none
---

**What.** The independent review of card TW39 (2026-12-05) parsed 718 distinct policy inputs on main and on the branch: every preset, profile, fixture policy and test policy the repository holds. Every outcome was identical: the same parsed bytes for each one that loads, and the same refusal for each one that does not.

**Why.** The card's Guard says no registered preset, profile or fixture may move. The sha256 pins cover the three presets and the two profiles; the review covered the rest.

**Result.** No policy without a new option parses differently on the branch. Each new option is refused by name at every entry point that takes a policy document: the loader, `Plane.simulate`, `exportCedar` and `policyDiff`.

**Consequence.** None. The pins in `load-options.test.ts` and `conditions.test.ts` keep the strongest part of this proof in the suite.
