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

**What.** An expected rule may hold `{policy}` for the id of the policy the case runs against (`"{policy}/write/person"`, quoted in YAML flow maps). The runner substitutes it before comparing and names the substituted rule in a failure. The five starter suites use it for every rule naming a policy; `engram/...` rules stay literal.

**Why.** The orchestrator's decision on the open question: one suite should run against several policies, and a cross run should fail only where a decision differs (review E2.20-11). A rule written with the policy id fails under every other policy even where the decision is the same.

**Result.** The SMALL suite with `{policy}` passes and fails alike under strict, medium and permissive. Medium's suite under strict now fails 5 of 22, none on its rule alone.

**Consequence.** A suite that names a literal id still works; the placeholder is opt-in.
