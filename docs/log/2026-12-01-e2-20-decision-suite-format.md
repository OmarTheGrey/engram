---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/cases.ts
  - packages/core/policies/tests/medium.yaml
supersedes: none
---

**What.** A suite declares actors and items once by name (Cerbos's principals and resources), with `item` defaults merged under each item and a case's `with` over it. An item's id is fixed by its place, so a run is reproducible. A rewrite case names `existing`, whose id the written item takes. `expect` needs `decision` (allow or deny); `status`, `rule` and `check` are compared only when given. A rule is the exact policy_id, so a suite names its policy's id. The suite's `policy` field (a preset, or a file relative to the suite) is the CLI's default for --policy.

**Why.** Short YAML that reads as the policy's stance, in the event's own words.

**Result.** The five starter suites have 20 to 23 cases each and share one vocabulary.

**Consequence.** A suite naming rules is not portable across policies; a `{policy}` placeholder would fix that.
